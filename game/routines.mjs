// What everybody does with their day (no DOM, no GL). A pure function of who they are, the map and the clock: nothing is stored.
//
// createRoutines({ places, ways, stops, person, drowned, changes })
//   ways: createWays (its tripBetween and alongWay); stops: the ones it was made with. person(id) -> whoIs, asked once for each.
//   drowned(id) -> bool. changes(id) -> what happened to somebody (see dayOf) or null: then all that is said here counts with it.
//
//   dayOf(who, day, changed)   the stages that fill the day's 24 hours, one after another, all in whole game minutes; not to be changed:
//     { from, to (clock.ms), what, key, place, inside, with, start, for }
//     what     sleep, home, near (outside their own door: key of NEAR), breakfast, lunch, supper, work, break, like (key of HOBBIES),
//              goal (key of ERRANDS), visit, host, cv, queue, wait, police, held; between two places: way, bus
//     place    { kind, name, x, y, zone }: a workplace of places.mjs, a home, or "away": where they leave the map for a job it lacks
//     inside   not to be seen from the street
//     with     the id of whom they are with all that time, on the way too: two together have one way
//     start    of a way or a bus: where it begins; `for`: what they are going to
//     changed  { what: "robbed" | "hurt" | "free", at, since }, in clock.ms: robbed, to the police or home; hurt, home; free, at the
//              station from `since` until `at` and then home. The next day is as always
//   stageAt(who, ms), outdoors(who, ms)
//   wayOf(who, stage)          of a stage "way", the way of ways.mjs: keep it while they are on it. They walk it from `from` to `to`
//   freeDays(who)              the days of a fortnight they do not work, 0 its first Monday
//   goalOf(who, day)           { key, place, from, until, with, why: { es, en } } or null: something they really do that day
//   sayStage(who, ms, { spoken })  { es, en }: "Va para el Cine Kino con su esposo", spoken "Voy para..."
//   timetable(ids)             who is outdoors near a place, for everybody at once: at the end
//
// A life day goes from waking up to waking up, at home both times, and may run past midnight. It is a list of anchors, what has its
// hour, put in one by one where they and their trips fit (`slot`): so nothing overlaps and nobody jumps. Then `fill` does the rest.
import { hash, personId, sectorOf } from "./citizens.mjs";
import { HOBBIES, SHIFTS, SHOWS, hobbyOn, likesOf, mealsOf } from "./needs.mjs";
import { HOURS } from "./prices.mjs";
import { BEATS, CINEMA_FAR, ERRANDS, INDOORS, LIKES, LIKE_FAR, MEALS, NEAR, ROUNDS, SAY, WORK } from "./routines-data.mjs";

const MIN = 1000, DAY = 1440 * MIN, CELL = 32;
const WALK = 80, BUS = 160; // units a game minute, out of sight. On screen they walk at half of it: the streets make up for that
const NIGHT = 1440, SLEEP = 390, READY = 45; // minutes: midnight; the least they sleep; from bed to the door
const POLICE_SHIFTS = { day: [360, 1080], night: [1080, 1800] }; // in pairs, twelve hours
const LAST_CLASS = 1320, SOON = 150 * MIN; // let out so little before they get up, that day begins then
const OPEN_AIR = new Set(["park", "plaza", "court", "lake", "jetty", "gym", "playground", "stall", "gasolinera"]);
const REST_AT_WEEKENDS = new Set(["office", "class", "banco", "school", "city-hall", "congress", "health-post"]), DAY_AND_NIGHT = new Set(["hospital", "gasolinera", "airport", "hotel"]);
const WEEKENDS = [5, 6, 12, 13], ALL = Array.from({ length: 14 }, (_, d) => d);
const DRIVES = new Set(["taxi", "airport-taxi", "bus", "school-bus"]);
const WINDOW = { breakfast: [240, 690], lunch: [660, 1020], supper: [1020, 1410] }, LASTS = { breakfast: 25, lunch: 40, supper: 40 };
// How likely they are to be out near their door, by the hour, when they are at home and awake.
const OUT = [0, 0, 0, 0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95, 0.95, 0.95, 0.8, 0.8, 0.95, 0.95, 0.9, 0.7, 0.6, 0.5, 0.3, 0.15, 0.07, 0.05];

const markOf = (text) => [...text].reduce((n, ch) => Math.imul(n ^ ch.codePointAt(0), 0x01000193), 0x811c9dc5);
const hobbies = new Map(HOBBIES.map((h) => [h.key, h])), errands = new Map(ERRANDS.map((e) => [e.key, { ...e, mark: markOf(e.key) }]));
const mod = (n, m) => (n % m + m) % m;
const roll = (a, b, salt) => hash(hash(1, a, salt), b, salt + 1) / 2 ** 32; // 0 to 1; salts from 100 on: the others have those before
const between = (from, span, a, b, salt) => from + Math.floor(roll(a, b, salt) * span);
const same = (a, b) => a.x === b.x && a.y === b.y;
const cells = (a, b) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / CELL;
const nearest = (list, a) => list.reduce((best, q) => !best || cells(a, q) < cells(a, best) ? q : best, null);
const atLeast = (a, b) => cells(a, b) * CELL / BUS; // minutes: as the crow flies, all the way by bus
const inOrder = (a, b) => a.from - b.from || a.to - b.to;
const hoursOf = (kind, thing) => Array.isArray(HOURS[kind]) ? HOURS[kind] : HOURS[kind]?.[thing];
const openFor = (place, thing, from, to) => { const h = hoursOf(place.kind, thing); return !h || (from >= h[0] && to <= h[1]); };
const byNight = (shift) => !!shift && shift[1] > NIGHT;
const calls = (a) => a.what === "visit" || a.what === "host", together = (a, b) => a.with != null && a.with === b.with && !calls(a) && !calls(b);
const PAUSE = Symbol("no more searches in this frame");

export function createRoutines({ places, ways, stops = [], person, drowned = () => false, changes = () => null }) {
  // ---- Who and where
  const folk = new Map(), homePlace = (h) => ({ kind: "home", name: null, x: h.x, y: h.y, zone: h.zone });
  // What a day needs of whoIs, kept for good: the rest of it is several times as much.
  function keep({ id, sex, age, first, last, spouse, pet, job, lives, traits }) {
    const officer = places.officerOf(id), door = places.homeOf(id), p = { id, sex, age, first, last, spouse, pet, job, lives, traits, officer, home: homePlace(door), house: door.kind === "house" };
    p.lead = Math.min(id, (officer ? officer.partner : spouse) ?? id); // whose dice the two share
    p.work = workOf(p, places.postOf(id));
    p.free = restOf(p);
    p.rise = Math.round(mealsOf(p, 0).breakfast.at / MIN) - 30;
    folk.set(id, p);
    return p;
  }
  const get = (id) => folk.get(id) ?? keep(person(id)), self = (who) => folk.get(who.id) ?? keep(who);
  const mateOf = (p) => p.spouse != null && !drowned(p.spouse) ? get(p.spouse) : null;
  // Of the same block: the ones they visit.
  function blockOf(p) {
    const { sx, sy } = sectorOf(p.id);
    return p.block ??= [0, 1, 2, 3].map((slot) => personId(sx, sy, slot)).filter((id) => id !== p.id && id !== p.spouse && places.homeOf(id));
  }

  let byKind = null, doors = null;
  function placesOf(kind, thing) {
    if (!byKind) {
      byKind = new Map();
      for (const w of places.workplaces()) (byKind.get(w.kind) ?? byKind.set(w.kind, []).get(w.kind)).push(w);
    }
    const list = byKind.get(kind) ?? [];
    return thing ? list.filter((w) => !w.sells || w.sells === thing) : list;
  }
  const homes = () => doors ??= places.homes.map(homePlace);

  // The least out of the way from a to b, with some luck of each place's own: they do not all go to the same one, and a new one only
  // takes those it wins. null when there is none within `far` cells.
  function pick(list, a, b, id, salt, far, not = null) {
    const straight = cells(a, b);
    let best = null, least = Infinity;
    for (const q of list) {
      const out = (cells(a, q) + cells(q, b) - straight) / 2;
      if (out > far || (not && same(q, not))) continue;
      const luck = (out + 8) * (0.5 + roll(hash(1, q.x, q.y), id, salt));
      if (luck < least) { least = luck; best = q; }
    }
    return best;
  }

  // From a to b for somebody: their minutes, or by bus { min, times, on, off }, its three parts and two stops. A search is what a day
  // costs most: they come back by the streets they went, and what was found is kept for about two days of everybody, without the ways.
  const trips = new Map(), KEPT = 40000, cellOf = ({ x, y }) => Math.floor(y / CELL) * 512 + Math.floor(x / CELL);
  const isBack = (a, b) => cellOf(a) > cellOf(b) && a.kind !== "street"; // whichever is asked first. Out in a street no way may end
  let searches = Infinity; // how many more may be made now
  function trip(a, b, id) {
    if (same(a, b)) return 0;
    const [from, to] = isBack(a, b) ? [b, a] : [a, b], key = (cellOf(from) * 262144 + cellOf(to)) * 16384 + id;
    let t = trips.get(key);
    if (t !== undefined) return t;
    if (searches <= 0) throw PAUSE;
    searches--;
    const w = ways.tripBetween(from, to, id), last = (units, pace) => Math.max(1, Math.ceil(units / pace));
    if (!w?.first || (w.ride && !w.last)) t = Infinity;
    else if (!w.ride) t = last(w.first.length, WALK);
    else {
      const stop = (way, units) => { const { x, y } = ways.alongWay(way, units); return { kind: "stop", name: null, x, y }; }, times = [last(w.first.length, WALK), last(w.ride, BUS), last(w.last.length, WALK)];
      t = { min: times[0] + times[1] + times[2], times, on: stop(w.first, Infinity), off: stop(w.last, 0) };
    }
    if (trips.size >= KEPT) trips.delete(trips.keys().next().value);
    trips.set(key, t);
    return t;
  }
  const minutes = (a, b, id) => { const t = trip(a, b, id); return t.min ?? t; };
  const walker = (p, other) => other == null ? p.id : Math.min(p.id, other); // each has their own streets; two together, the lower id's

  // ---- Work
  // { place, say: key of WORK, inside }; for those who go from place to place also `rounds`, of ROUNDS, and `beat`, the places
  function workOf(p, post) {
    const { kind, key, at } = p.job, zone = (q) => places.zoneAt(q.x, q.y)?.key;
    if (kind !== "work" && kind !== "study") return null;
    const own = post && { ...post, zone: zone(post) }, rounds = ROUNDS[p.officer ? "police" : key], reached = (place) => place && minutes(p.home, place, p.id) < Infinity ? place : p.home;
    if (p.officer) {
      const zones = BEATS[p.officer.beat] ?? [p.officer.beat], beat = places.workplaces().filter((w) => w.kind !== "building" && zones.includes(w.zone));
      const first = homePlace(places.homeOf(p.lead)); // the same for both
      return { place: reached(own ?? beat.find((w) => w.kind === "plaza") ?? pick(beat, first, first, p.lead, 100, Infinity)), say: "police", rounds, beat, inside: false };
    }
    if (rounds) {
      const place = reached(own ?? pick(homes(), p.home, p.home, p.id, 100, rounds.far, p.home));
      return { place, say: key, rounds, beat: homes().filter((q) => cells(place, q) <= rounds.far), inside: !!rounds.inside };
    }
    if (at === "home") return { place: p.home, say: "home", inside: true };
    if (own && !DRIVES.has(key) && reached(own) === own) return { place: own, say: kind === "study" ? "study" : "place", inside: !OPEN_AIR.has(own.kind) };
    // What the map has not: they leave by the nearest stop and are out of sight until they are back.
    const away = reached(nearest(stops, p.home));
    return { place: { kind: "away", name: null, x: away.x, y: away.y, zone: zone(away) }, say: DRIVES.has(key) ? key.replace("airport-", "") : kind === "study" ? "study" : "away", inside: true };
  }
  const workKind = (p) => p.work.place.kind === "away" ? p.job.place : p.work.place.kind;

  function restOf(p) {
    const { kind, hours, at } = p.job, n = hash(1, p.lead, 102);
    if (kind === "seeking") return WEEKENDS;
    if (!p.work) return ALL;
    if (hours === "night" || p.officer || DAY_AND_NIGHT.has(workKind(p))) return [n % 7, (n + 1) % 7].flatMap((d) => [d, d + 7]).sort((a, b) => a - b); // two a week, by turns
    if (kind === "study" || at === "home" || REST_AT_WEEKENDS.has(workKind(p))) return WEEKENDS;
    return [n % 5, n % 5 + 7, n & 64 ? 6 : 13];
  }
  const isFree = (p, day) => p.free.includes(mod(day, 14));

  // Their shift of a day, [from, to] in minutes, within the hours of the place; null when they do not work.
  function shiftOf(p, day) {
    if (!p.work || isFree(p, day)) return null;
    if (p.shift) return p.shift;
    let [from, to] = (p.officer ? POLICE_SHIFTS : SHIFTS)[p.job.hours] ?? SHIFTS.day;
    const hours = p.officer ? null : hoursOf(workKind(p), p.job.key);
    if (hours) { from = Math.max(from, hours[0]); to = Math.min(to, hours[1]); }
    if (p.job.kind === "study") to = Math.min(to, LAST_CLASS);
    return p.shift = [from, to];
  }
  const toWork = (p) => minutes(p.home, p.work.place, p.id), fromWork = (p) => minutes(p.work.place, p.home, p.id);
  const trait = (p, en) => p.traits.some((t) => t.en === en);

  function wakeOf(p, day) {
    const today = shiftOf(p, day), before = shiftOf(p, day - 1);
    if (byNight(before)) return between(840, 40, p.id, day, 104);
    let at = p.rise + (today ? 0 : between(0, 30, p.id, day, 106) + (trait(p, "a night owl") ? 75 : 0));
    if (today && !byNight(today)) at = Math.min(at, today[0] - toWork(p) - READY);
    return before ? Math.max(at, before[1] - NIGHT + fromWork(p) + 30 + 420) : at; // home late, up late
  }
  const bedOf = (p) => 1350 + Math.round((p.rise - 405) / 2) + (trait(p, "a night owl") ? 60 : trait(p, "an early riser") ? -45 : 0);

  // ---- Anchors: { what, key, n, place, from, to, inside, with }. Parts are anchors with `dur` for from and to, and the `hours` of the place.
  const at = (what, place, from, to, more) => ({ what, place, from, to, inside: !OPEN_AIR.has(place.kind), ...more });
  const part = (what, place, dur, hours, more) => ({ what, place, dur, hours, inside: !OPEN_AIR.has(place.kind), ...more });
  const mealOf = (p, day, name) => { const m = mealsOf(p, day)[name]; return { ...m, at: Math.round((m.at - day * DAY) / MIN) }; };

  function lay(p, parts) {
    let t = 0;
    return parts.map(({ dur, ...it }, i) => {
      if (i) t += minutes(parts[i - 1].place, it.place, walker(p, together(parts[i - 1], it) ? it.with : null));
      return { ...it, from: t, to: t += dur };
    });
  }
  // From when to when they may start for every part to be within its hours.
  function mayStart(laid) {
    let lo = -Infinity, hi = Infinity;
    for (const a of laid) if (a.hours) { lo = Math.max(lo, a.hours[0] - a.from); hi = Math.min(hi, a.hours[1] - a.to); }
    return [lo, hi];
  }
  // The start nearest to `want`, from lo to hi, at which they fit between two anchors with the trips there and on; null if none.
  function slot(p, list, laid, want, [lo, hi]) {
    const { place } = laid[0], last = laid.at(-1), dur = last.to, off = (start) => Math.abs(start - want), gaps = [];
    // The start in a gap, given what a trip takes; null when they do not fit.
    const start = ([a, b], far) => {
      const from = Math.max(lo, a.to + far(a.place, place)), until = Math.min(hi, b.from - dur - far(last.place, b.place));
      return from <= until ? Math.min(until, Math.max(from, want)) : null;
    };
    for (let i = 1; i < list.length; i++) {
      const gap = [list[i - 1], list[i]], s = start(gap, atLeast);
      if (s !== null) gaps.push([...gap, off(s)]);
    }
    // The most promising first, so that few ways are searched for.
    let best = null;
    for (const gap of gaps.sort((a, b) => a[2] - b[2])) {
      if (best !== null && gap[2] >= off(best)) break;
      const s = start(gap, (a, b) => minutes(a, b, p.id));
      if (s !== null && (best === null || off(s) < off(best))) best = s;
    }
    return best;
  }
  function put(list, laid, from) {
    for (const { hours, ...a } of laid) list.push({ ...a, from: a.from + from, to: a.to + from });
    list.sort(inOrder);
  }
  // Puts the parts where they fit, the one marked `main` as near to `want` as it can be. Whether they did.
  function add(p, list, parts, want) {
    const laid = lay(p, parts), from = slot(p, list, laid, want - (laid.find((a) => a.main) ?? laid[0]).from, mayStart(laid));
    if (from !== null) put(list, laid, from);
    return from !== null;
  }
  // The same for two people with one start, `want` or up to four hours from it by quarters of an hour; null if none.
  function meet(p, list, laid, q, other, theirs, want) {
    const [lo, hi] = mayStart(laid);
    for (let k = 0; k <= 32; k++) {
      const start = want + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 15;
      if (start >= lo && start <= hi && slot(p, list, laid, start, [start, start]) !== null && slot(q, other, theirs, start, [start, start]) !== null) return start;
    }
    return null;
  }

  // The shop a meal is bought at, near where they are; null for at home.
  const tableFor = (p, m, near, salt, far) => m.place === "home" ? null : pick(placesOf(m.place, m.thing), near, near, p.id, salt, far);

  // A shift at one place: lunch near it, or at home when that is near, or there; and a few minutes outside now and then.
  function shiftAt(p, day, [from, to]) {
    const { place, inside, say } = p.work, home = say === "home", seen = place.kind !== "away", airs = inside && seen, out = [];
    let t = from, k = 0;
    const work = (until) => { if (until > t) out.push(at("work", place, t, until, { inside })); t = until; };
    const outside = (dur) => { out.push(home ? near(p, day, t, t + dur, k) : at("break", place, t, t + dur, { inside: false })); t += dur; };
    const until = (end) => {
      const every = home ? 65 : 140;
      for (; airs && end - t > every + 45; k++) {
        work(t + between(every - 20, 40, p.id, day * 16 + k, 108));
        outside(between(home ? 18 : 12, 12, p.id, day * 16 + k, 110));
      }
      work(end);
    };
    const m = mealOf(p, day, "lunch");
    if (from <= m.at - 30 && to >= 810) {
      until(Math.max(from + 100, Math.min(to - 90, m.at)));
      const table = !seen ? null : tableFor(p, m, place, 112, 40) ?? (placesOf(m.place, m.thing).length ? null : p.home), go = table ? minutes(place, table, p.id) : Infinity;
      if (go <= 15 && openFor(table, m.thing, t + go, t + go + 35)) {
        out.push(at("lunch", table, t + go, t + go + 35));
        t += go + 35 + minutes(table, place, p.id);
      } else {
        out.push(at("lunch", place, t, t + 30, { inside })); t += 30;
        if (airs) outside(between(15, 15, p.id, day, 114));
      }
    }
    until(to);
    return out;
  }

  // A shift from place to place, that ends where it began. Two officers have the same one: that of the lower id.
  function shiftRound(p, day, [from, to]) {
    const { place, rounds, inside, beat } = p.work, mate = p.officer?.partner ?? null, paired = mate !== null && !drowned(mate), lead = p.officer ? get(p.lead) : p;
    const more = paired ? { inside, with: mate } : { inside }, go = (a, b) => minutes(a, b, walker(p, paired ? mate : null)), out = [], [least, most] = rounds.stay;
    const lunch = mealOf(lead, day, "lunch"), supper = mealOf(lead, day, "supper"), m = from <= lunch.at - 30 && to >= 810 ? lunch : from <= supper.at && to > NIGHT ? supper : null;
    let here = place, t = from, due = m ? Math.max(m.at, from + 90) : Infinity;
    for (let k = 0; ; k++) {
      let end = Math.min(to - go(here, place), between(t + least, most - least, lead.id, day * 64 + k, 116));
      out.push(at("work", here, t, end, more));
      if (end >= due && to - end > 90) {
        due = Infinity;
        const table = tableFor(lead, m, here, 112, 25), far = table ? go(here, table) : Infinity, eats = far <= 10 && openFor(table, m.thing, end + far, end + far + 35);
        out.push(eats ? at(m.meal, table, end + far, end + far + 35, { with: more.with }) : at(m.meal, here, end, end + 30, more));
        if (eats) here = table;
        end = out.at(-1).to;
      }
      const next = p.job.key === "delivery" && k & 1 ? place : pick(beat, here, here, lead.id, 200 + day * 64 + k, rounds.far, here), far = next ? go(here, next) : Infinity;
      if (end + far + least + (next ? go(next, place) : 0) > to) { // no time for another
        const back = end + go(here, place);
        if (back < to) out.push(at("work", place, back, to, more)); // where they began is theirs to be in
        return out;
      }
      t = end + far; here = next;
    }
  }

  // ---- What they do besides
  // The last days made, of a few people: each is asked for by those who live with them or near them.
  const memories = [];
  function lately(size, make) {
    const kept = new Map();
    memories.push(kept);
    return (p, day) => {
      const key = p.id * 65536 + day;
      let v = kept.get(key);
      if (v === undefined) {
        v = make(p, day);
        if (kept.size >= size) kept.clear();
        kept.set(key, v);
      }
      return v;
    };
  }

  // Up, the shift and home by the latest: what nothing else moves.
  const framed = lately(64, (p, day) => {
    const shift = shiftOf(p, day), wake = wakeOf(p, day), end = wakeOf(p, day + 1) + NIGHT, latest = byNight(shift) ? shift[1] + fromWork(p) + 55 : end - SLEEP, list = [at("home", p.home, wake, wake), at("home", p.home, latest, latest)];
    if (shift) list.push(...(p.work.rounds ? shiftRound : shiftAt)(p, day, shift));
    if (byNight(shift) && !byNight(shiftOf(p, day - 1))) { // a nap before the first night
      const from = Math.max(wake + 240, shift[0] - toWork(p) - 260);
      list.push(at("sleep", p.home, from, from + 150));
    }
    return { shift, wake, end, latest, list: list.sort(inOrder) };
  });

  // Which of the two of a home takes the dog out that day: whoever likes to, else by turns.
  function hasDog(p, day) {
    if (p.pet?.kind !== "dog") return false;
    const mate = mateOf(p);
    if (!mate) return true;
    const [a, b] = p.id < mate.id ? [p, mate] : [mate, p], likes = (q) => hobbyOn(q, day)?.key === "dog";
    return (likes(a) || (!likes(b) && (day + a.id) % 2 === 0) ? a : b) === p;
  }

  // The parts of a like, a list for each hour it may be at, the nearest to `want` first; [] when no such place is near enough to the way from a to b.
  function likeParts(p, key, a, b, want) {
    const h = hobbies.get(key), film = key === "cinema", place = h.place === "home" ? p.home : pick(placesOf(h.place, h.thing), a, b, p.id, 120, film ? CINEMA_FAR : LIKE_FAR), [dur] = LIKES[key];
    if (!place) return [];
    if (!film) return [[part("like", place, dur, h.hours, { key, main: true })]];
    return [...SHOWS].sort((s, t) => Math.abs(s - want) - Math.abs(t - want)).map((s) => [part("queue", place, 15, undefined, { key, inside: false }), part("like", place, dur, [s, s + dur], { key, main: true })]);
  }
  function errandParts(id, e, day, a, b) {
    const place = pick(e.kinds.flatMap((kind) => placesOf(kind)), a, b, id, 122 + mod(day, 5), e.far);
    // The way there may be much longer than it looks, on the hillside.
    return place && Math.min(minutes(a, place, id), minutes(b, place, id)) <= e.far * 0.6 ? [[part("goal", place, e.dur, hoursOf(place.kind) ?? e.hours, { key: e.key, n: Math.floor(roll(id, day, 128) * e.does.length), main: true })]] : [];
  }
  // One of the errands there is a place for, by luck: another place only changes the day of those it wins. null when there is none.
  function draw(p, id, day, salt, fits) {
    let best = null, least = Infinity;
    for (const e of errands.values()) {
      if ((e.days && (e.days === "week") !== mod(day, 7) < 5) || (e.ages && (p.age < e.ages[0] || p.age > e.ages[1])) || !fits(e)) continue;
      if (e.key === "visit" ? !blockOf(p).length : !e.kinds.some((kind) => placesOf(kind).length)) continue;
      const luck = -Math.log(roll(e.mark ^ id, day, salt) + 1e-12) / e.w;
      if (luck < least) { least = luck; best = e; }
    }
    return best;
  }

  // What the two of a home do together, from what both have free: a like they share, or an errand. Out of their door and back in at the
  // same minutes: { laid, from }, or null. Asked with the lower id.
  const outing = lately(64, (a, day) => {
    const b = mateOf(a), weekend = mod(day, 7) > 4, ha = hobbyOn(a, day), hb = hobbyOn(b, day), shared = ha && ha.key === hb?.key ? ha.key : null;
    const e = !shared && !(weekend && ha && hb) && roll(a.id, day, 130) < (weekend ? 0.6 : 0.2) ? draw(a, a.id, day, 132, (x) => x.pair) : null;
    if (!shared && !e) return null;
    const want = shared ? Math.round((ha.from - day * DAY) / MIN) : weekend ? between(630, 330, a.id, day, 134) : 1110, home = part("home", a.home, 0);
    const mine = framed(a, day).list, theirs = framed(b, day).list;
    for (const parts of shared ? likeParts(a, shared, a.home, a.home, want) : errandParts(a.id, e, day, a.home, a.home)) {
      const laid = lay(a, [home, ...parts, home].map((x) => ({ ...x, with: b.id }))), main = laid.find((x) => x.main);
      const from = meet(a, mine, laid, b, theirs, laid, (shared === "cinema" ? main.hours[0] : want) - main.from);
      if (from !== null) return { laid, from };
    }
    return null;
  });
  const coupled = lately(64, (p, day) => {
    const f = framed(p, day), mate = mateOf(p), o = mate && outing(p.id < mate.id ? p : mate, day);
    if (!o) return { ...f, out: null };
    const list = [...f.list];
    put(list, o.laid.map((a) => ({ ...a, with: mate.id })), o.from);
    return { ...f, list, out: list.find((a) => a.main) };
  });

  // The errand of the day, whether or not it will fit: one of ERRANDS, "cv" or null.
  const drawn = lately(128, (p, day) => {
    if (p.job.kind === "seeking" && mod(day, 7) < 5 && roll(p.id, day, 136) < 0.65) return "cv";
    return roll(p.id, day, 138) < (!p.work || isFree(p, day) ? 0.97 : hobbyOn(p, day) ? 0.4 : 0.8) ? draw(p, p.id, day, 140, () => true) : null;
  });
  // When they would rather go: after work, or before it when it begins late.
  const wantOf = (p, day, shift, salt) => !shift ? between(555, 130, p.id, day, salt) : byNight(shift) ? 930 : shift[0] < 780 ? shift[1] + 20 : 600;

  // A visit to somebody of the block who has nothing else then, and stays in for it: { host, from, to }, or null.
  const visit = lately(64, (p, day) => {
    if (drawn(p, day)?.key !== "visit") return null;
    const hosts = blockOf(p).filter((id) => !drowned(id) && drawn(get(id), day)?.key !== "visit");
    if (!hosts.length) return null;
    const host = get(hosts[Math.floor(roll(p.id, day, 142) * hosts.length)]), { dur, hours } = errands.get("visit"), mine = coupled(p, day), theirs = coupled(host, day), there = [part("visit", host.home, dur, hours)];
    const from = meet(p, mine.list, lay(p, there), host, theirs.list, lay(host, there), mine.shift && theirs.shift ? 1140 : wantOf(p, day, mine.shift ?? theirs.shift, 144));
    return from === null ? null : { host, from, to: from + dur };
  });
  // Those who come, [from, to, id]: two at once make one visit.
  function guestsOf(p, day) {
    const out = [];
    for (const id of blockOf(p)) {
      const v = drowned(id) ? null : visit(get(id), day);
      if (v?.host === p) out.push([v.from, v.to, id]);
    }
    return out.sort((a, b) => a[0] - b[0]).filter((v, i) => {
      const last = out[i - 1];
      if (!last || v[0] > last[1]) return true;
      last[1] = Math.max(last[1], v[1]);
      return false;
    });
  }

  // Taking a CV to two or three places of their trade; to offices when the map has none.
  function cvParts(p, day) {
    const own = placesOf(p.job.trade?.place), list = own.length ? own : placesOf("building").filter((w) => w.floors > 1), out = [];
    for (let k = 0, here = p.home; k < 3; k++) {
      const next = pick(list.filter((w) => !same(w, p.home) && !out.some((s) => same(s.place, w))), here, here, p.id, 160 + mod(day, 7) * 4 + k, k ? 30 : 160);
      if (!next) break;
      out.push(part("cv", next, between(12, 14, p.id, day + k, 146), hoursOf(next.kind) ?? [480, 1080], { key: "cv", main: !k }));
      here = next;
    }
    return out;
  }

  function planned(p, day) {
    const { shift, end, latest, list: base, out } = coupled(p, day), list = [...base], { home } = p, free = !shift, e = drawn(p, day), v = visit(p, day);
    const work = shift && p.work.place.kind !== "away" ? p.work.place : home, did = (what) => list.findLast((a) => a.what === what && a.main);
    let goal = out;

    for (const [from, to, guest] of guestsOf(p, day)) list.push(at("host", home, from, to, { key: "visit", with: guest }));
    if (v) { list.push(at("visit", v.host.home, v.from, v.to, { key: "visit", with: v.host.id })); goal ??= list.at(-1); }
    list.sort(inOrder);
    if (e === "cv") for (let parts = cvParts(p, day); parts.length; parts.pop()) if (add(p, list, parts, between(540, 60, p.id, day, 148))) { goal ??= did("cv"); break; }

    // The like of the day. Whoever has a free day in the week keeps the one of the weekend for it.
    const h = hobbyOn(p, day), key = h?.key ?? (p.work && free && mod(day, 7) < 5 ? likesOf(p).weekend : null), film = key === "cinema";
    if (key && out?.key !== key && (key !== "dog" || hasDog(p, day))) {
      const want = h ? Math.round((h.from - day * DAY) / MIN) : 660;
      if (likeParts(p, key, home, work, want).some((parts) => add(p, list, parts, film ? parts[1].hours[0] : want)) && (free || !e)) goal ??= did("like");
    }

    function eat(name, m, hours, near) {
      if (list.some((a) => a.what === name)) return;
      const table = tableFor(p, m, near, 150, 40), open = table && hoursOf(table.kind, m.thing);
      if (table && minutes(near, table, p.id) <= 20 && add(p, list, [part(name, table, 30, open ? [Math.max(hours[0], open[0]), Math.min(hours[1], open[1])] : hours)], m.at)) return;
      const at_home = (dur, hours_) => add(p, list, [part(name, home, dur, hours_)], m.at);
      at_home(LASTS[name], hours) || at_home(LASTS[name], [hours[0] - 90, hours[1] + 60]) || at_home(15, [hours[0] - 120, hours[1] + 120]); // or they go without
    }
    // Two of a home have supper at the same hour, when both are in.
    const mate = mateOf(p), supper = mealOf(p, day, "supper");
    if (mate && mate.id < p.id) supper.at = mealOf(mate, day, "supper").at;
    if (!byNight(shiftOf(p, day - 1))) eat("breakfast", mealOf(p, day, "breakfast"), WINDOW.breakfast, work);
    eat("lunch", mealOf(p, day, "lunch"), WINDOW.lunch, home);
    eat("supper", supper, WINDOW.supper, home);
    if (byNight(shift)) add(p, list, [part("breakfast", home, 20)], shift[1]); // back from the night, before bed: tomorrow's

    const go = (what, want) => errandParts(p.id, what, day, home, work).some((parts) => add(p, list, parts, want));
    // An errand; when it is too far or does not fit, the next one they would have drawn.
    function errand(want, salt, first) {
      const no = new Set(["visit", ...list.map((a) => a.key)]);
      for (let x = first && !no.has(first.key) ? first : draw(p, p.id, day, salt, (x) => !no.has(x.key)), k = 0; x && k < 4; k++, x = draw(p, p.id, day, salt, (x) => !no.has(x.key))) {
        if (go(x, want)) { goal ??= did("goal"); return; }
        no.add(x.key);
      }
    }
    if (e && e !== "cv" && !(e.key === "visit" && v)) errand(wantOf(p, day, shift, 152), 140, e);
    if (free) for (let k = 0; k < 2; k++) if (roll(p.id, day * 2 + k, 154) < 0.75) errand(between(k ? 1100 : 880, 120, p.id, day, 158 + k), 156 + k);
    return { list, end, latest, goal };
  }

  // ---- From anchors to stages, in minutes of the life day
  function near(p, day, from, to, k, before = null) {
    const hour = mod(Math.floor(from / 60), 24), dog = (hour < 10 || hour === 12 || hour === 13 || hour > 16) && hasDog(p, day + Math.floor(from / NIGHT)) && roll(p.id, day * 128 + k, 190) < 0.6;
    const keys = (dog ? ["dog"] : hour < 11 ? ["sweep", "plants", "stroll", "chat", "sun", "read"] : hour < 17 ? ["sun", "chat", "stroll", "read", "door"] : ["door", "chat", "stroll", "plants"]).filter((key) => dog || (key !== before && (p.house || (key !== "sweep" && key !== "plants"))));
    return at("near", p.home, from, to, { key: keys[Math.floor(roll(p.id, day * 128 + k, 192) * keys.length)], inside: false });
  }
  // At home and awake: a while in, a while out, never out twice running.
  function atHome(p, day, out, from, to) {
    for (let t = from, k = Math.floor(from / 15), before = out.findLast((s) => s.what === "near")?.key; t < to; k++) {
      const seed = day * 128 + k, last = out.at(-1), goes = to - t >= 15 && last?.what !== "near" && roll(p.id, seed, 194) < OUT[mod(Math.floor(t / 60), 24)];
      const span = goes ? between(25, 35, p.id, seed, 196) : between(12, 20, p.id, seed, 196), until = to - t - span < 12 ? to : t + span;
      if (goes) { out.push(near(p, day, t, until, k, before)); before = out.at(-1).key; }
      else if (last?.what === "home" && last.to === t) last.to = until;
      else out.push(at("home", p.home, t, until, { n: Math.floor(roll(p.id, seed, 198) * INDOORS.length) }));
      t = until;
    }
  }
  function travel(p, out, a, b, from) {
    const other = together(a, b) ? b.with : undefined, t = trip(a.place, b.place, walker(p, other)), back = isBack(a.place, b.place), round = p.work?.rounds && b.what === "work" && (a.what === "work" || (a.what in MEALS && !same(a.place, p.home)));
    const goal = { what: b.what, key: round ? "round" : b.key, n: b.n, place: b.place, with: b.with };
    const leg = (what, start, place, dur) => out.push({ what, start, place, from, to: from += dur, inside: what === "bus", with: other, back, for: goal });
    if (!t) return;
    if (!t.times) { leg("way", a.place, b.place, t); return; }
    const [on, off] = back ? [t.off, t.on] : [t.on, t.off], [first, ride, last] = back ? [...t.times].reverse() : t.times;
    leg("way", a.place, on, first);
    leg("bus", on, off, ride);
    leg("way", off, b.place, last);
  }
  /** The way of ways.mjs of a stage "way" of theirs. */
  function wayOf(who, { start, place, back, with: other }) {
    const way = back ? ways.wayBetween(place, start, walker(who, other)) : ways.wayBetween(start, place, walker(who, other));
    return back && way ? { cells: [...way.cells].reverse(), length: way.length } : way;
  }
  // list: anchors, from where they are now to the last thing they do. Then home, to bed at `bed` or once they are there, until `end`.
  // still: at home they stay in.
  function fill(p, day, list, bed, end, still = false) {
    const out = [], home = at("home", p.home, 0, 0), far = (a, b) => minutes(a, b, p.id);
    const stay = (from, to) => { if (to <= from) return; if (still) out.push(at("home", p.home, from, to, { n: 0 })); else atHome(p, day, out, from, to); };
    list.forEach((a, i) => {
      if (a.to > a.from) out.push(a);
      const b = list[i + 1];
      if (!b) return;
      const pair = together(a, b), here = same(a.place, p.home), there = same(b.place, p.home), direct = minutes(a.place, b.place, walker(p, pair ? b.with : null)), free = b.from - a.to - direct;
      if (here) { stay(a.to, b.from - direct); travel(p, out, a, b, b.from - direct); return; }
      if (there) { travel(p, out, a, free > 0 ? home : b, a.to); stay(a.to + direct, b.from); return; }
      if (free >= 40 && b.from - a.to >= far(a.place, p.home) + far(p.home, b.place) + 40) {
        const in_ = a.to + far(a.place, p.home), leave = b.from - far(p.home, b.place);
        travel(p, out, a, home, a.to); stay(in_, leave); travel(p, out, home, b, leave);
        return;
      }
      travel(p, out, a, b, a.to);
      if (free > 0) out.push(at("wait", b.place, a.to + direct, b.from, { inside: false, with: pair ? b.with : undefined }));
    });
    const last = list.at(-1), back = last.to + far(last.place, p.home), asleep = Math.min(end, Math.max(bed, back + 15));
    travel(p, out, last, home, last.to);
    stay(back, asleep);
    if (end > asleep) out.push(at("sleep", p.home, asleep, end));
    return out;
  }
  const inMs = (stages, day) => stages.map((s) => ({ ...s, from: day * DAY + s.from * MIN, to: day * DAY + s.to * MIN }));
  const life = lately(256, (p, day) => {
    const { list, end, latest, goal } = planned(p, day);
    return { stages: inMs(fill(p, day, list.slice(0, -1), Math.min(bedOf(p), latest), end), day), goal };
  });

  // The stages of a life day with what happened to them, when it was then and they were not asleep.
  function changedLife(p, day, change) {
    const { stages } = life(p, day), whole = (ms) => Math.floor(ms / MIN) * MIN, inMin = (ms) => (ms - day * DAY) / MIN, freed = change.what === "free", upTo = whole(change.at);
    const wakes = stages[0].from, end = stages.at(-1).to, start = freed && upTo < wakes && wakes - upTo < SOON ? upTo : wakes, since = freed ? whole(change.since ?? change.at) : upTo, s = stages.find((x) => since < x.to);
    if (upTo < start || since >= end || (!freed && s.what === "sleep")) return stages;
    const station = (from) => nearest(["police", "police-post"].flatMap((kind) => placesOf(kind)), from), out = stages.filter((x) => x.to <= since);
    let here = s.start ?? s.place, now = Math.max(since, start);
    if (since > s.from) {
      if (s.what === "way") here = { kind: "street", name: null, ...ways.alongWay(wayOf(p, s), (since - s.from) / MIN * WALK) };
      out.push({ ...s, to: since, place: here });
    }
    if (freed) {
      here = station(p.home) ?? placesOf("plaza")[0] ?? p.home; // the same whichever life day is asked
      now = Math.min(upTo, end);
      if (now > Math.max(since, start)) out.push(at("held", here, Math.max(since, start), now, { inside: true }));
      if (end - now < SOON) return out;
    }
    const list = [at("home", here, inMin(now), inMin(now), { inside: true })], police = change.what === "robbed" ? station(here) : null;
    let t = inMin(now);
    if (police && minutes(here, police, p.id) <= 30) { t += minutes(here, police, p.id); list.push(at("police", police, t, t += 25)); }
    t += minutes(list.at(-1).place, p.home, p.id);
    for (const name of ["lunch", "supper"]) {
      const m = mealOf(p, day, name).at;
      if (m >= t && m + 100 < inMin(end)) list.push(at(name, p.home, m, t = m + 40));
    }
    return [...out, ...inMs(fill(p, day, list, Math.min(bedOf(p), inMin(end) - 60), inMin(end), change.what === "hurt"), day)];
  }

  // ---- What is asked from outside
  function cut(p, day, change) {
    const from = day * DAY, to = from + DAY, out = [];
    for (const d of [day - 1, day]) for (const s of change ? changedLife(p, d, change) : life(p, d).stages) {
      if (s.to > from && s.from < to) out.push(s.from >= from && s.to <= to ? s : { ...s, from: Math.max(from, s.from), to: Math.min(to, s.to) });
    }
    return out;
  }
  const asAlways = lately(128, (p, day) => cut(p, day, null));
  const dayOf = (who, day, changed = changes(who.id)) => changed ? cut(self(who), day, changed) : asAlways(self(who), day);
  const stageAt = (who, ms) => dayOf(who, Math.floor(ms / DAY)).find((s) => ms < s.to);

  const doesOf = ({ what, key, n }) => what === "like" || what === "queue" ? LIKES[key][1] : errands.get(key)?.does?.[n];
  function goalOf(who, day) {
    const p = self(who), { goal } = life(p, day);
    if (!goal) return null;
    const { key, place, from, to } = goal, does = doesOf(goal), host = goal.what === "visit" ? nameOf(get(goal.with)) : null;
    const [es, en] = host ? [`a visitar a ${host}`, `to visit ${host}`] : key === "cv" ? ["a llevar una hoja de vida", "to hand in a CV"] : [`a ${does[0]}`, `to ${does[2]}`];
    return { key, place, from: day * DAY + from * MIN, until: day * DAY + to * MIN, with: goal.with ?? null, why: { es: finish(es, p, 0), en: finish(en, p, 1) } };
  }

  // ---- In words. i: 0 Spanish, 1 English
  const nameOf = (q) => `${q.first} ${q.last.split(" ")[0]}`;
  function zoneOf(place) { // ["en", "de"] in Spanish, the same in English
    const { es, en } = places.zoneAt(place.x, place.y).name;
    return es === "Centro" ? [["en el Centro", "del Centro"], ["in the Centro", "in the Centro"]] : [[`en ${es}`, `de ${es}`], [`in ${en}`, `in ${en}`]];
  }
  const PREPOSITION = { lake: ["junto a", "by"], park: ["en", "in"], plaza: ["en", "in"], court: ["en", "on"] };
  // [at the place, the place]
  function whereOf(p, { what, place, inside }, i) {
    const of = zoneOf(place)[i][1], study = p.job.kind === "study";
    if (place.kind === "home" && same(place, p.home)) return [["en la casa", "la casa"], ["at home", "home"]][i];
    if (p.work && same(place, p.work.place) && (what in MEALS || what === "wait")) return study ? [["donde estudia", "clase"], ["at college", "college"]][i] : [["en el trabajo", "el trabajo"], ["at work", "work"]][i];
    if (place.kind === "home" && !inside) return [["en la calle", "la calle"], ["in the street", "the street"]][i];
    const name = place.name ? [place.name.es, place.name.en][i] : [`${place.kind === "home" ? "una casa" : "un edificio"} ${of}`, `a ${place.kind === "home" ? "house" : "building"} ${of}`][i];
    return [`${PREPOSITION[place.kind]?.[i] ?? (i ? (place.name ? "at" : "in") : "en")} ${name}`, name];
  }
  // The marks of routines-data.mjs; what goes in for one may have others.
  function finish(text, p, i, spoken = false, words = {}) {
    const all = { d: [p.pet?.sex === "f" ? "la perrita" : "el perro", "the dog"][i], ...words }, put_ = (s) => s.replace(/%(\w)/g, (_, k) => all[k] ?? "");
    const said = put_(put_(text)).replace(/\[([^/\]]*)\/([^\]]*)\]/g, (_, told, own) => spoken ? own : told).replace(/\{([^{}|]*)\|([^{}]*)\}/g, (_, m, f) => p.sex === "f" ? f : m);
    return i ? said : said.replace(/\b(a|de) el /g, (_, w) => w === "a" ? "al " : "del ");
  }

  function lineOf(p, s, b, free) {
    const home = same(b.place, p.home);
    if (!s.start) return s.what === "work" ? WORK[p.work.say].at : s.what === "near" ? NEAR[s.key] : s.what === "goal" ? SAY.like : s.what === "break" && p.job.kind === "study" ? SAY.recess : s.what === "home" && free ? SAY.off : SAY[s.what];
    if (home) return SAY.to_home;
    if (b.what === "work" || b.what === "break") return WORK[p.work.say][b.key ?? "to"];
    if (b.what === "visit" || b.what === "cv" || b.what === "police") return SAY[`to_${b.what}`];
    return b.what in MEALS ? SAY.to_eat : SAY.to_like;
  }
  function sayStage(who, ms, { spoken = false } = {}) {
    const p = self(who), s = stageAt(p, ms), b = s.start ? { ...s.for, inside: true } : s, mate = mateOf(p), free = !!p.work && isFree(p, Math.floor(ms / DAY)), line = lineOf(p, s, b, free), post = p.work?.say === "place" ? places.postOf(p.id) : null;
    let beside = false; // together is only said when the other one's day says so too
    if (mate) { const o = stageAt(mate, ms); beside = o.what === s.what && same(o.place, s.place) && (s.with === mate.id ? o.with === p.id : s.what in MEALS); }
    const does = doesOf(b), [es, en] = [0, 1].map((i) => {
      const [there, name] = whereOf(p, b, i), [zone, of] = zoneOf(b.place)[i], doing = does?.[i * 2 + 1] ?? "";
      return finish(line[i] + (s.what === "bus" ? SAY.bus[i] : ""), p, i, spoken, {
        p: there, q: name, z: zone, h: i ? `at a house ${zone}` : `en una casa ${of}`, a: post ? [post.address.es, post.address.en][i] : "",
        w: !beside ? "" : i ? ` with [{his|her}/my] ${mate.sex === "f" ? "wife" : "husband"}` : ` con [su/mi] ${mate.sex === "f" ? "esposa" : "esposo"}`,
        n: b.what === "visit" || b.what === "host" ? nameOf(get(b.with)) : "", i: b.what in MEALS ? MEALS[b.what][i] : does?.[i * 2] ?? "", g: doing, G: doing && doing[0].toUpperCase() + doing.slice(1), x: INDOORS[s.n ?? 0]?.[i],
      });
    });
    return { es, en };
  }

  /**
   * Who is outdoors near a place, for all `ids` at once, today and tomorrow: only what is outdoors, 12 bytes a stage.
   *   step(ms, n)   every frame, a bit more: first the day of ms, then the next one, in the order of ids (those near Kino first). n:
   *                 the ways that may be searched for, a person counting as four
   *   ready(day)
   *   near(x, y, r, ms, out)  the ids of those who are within the square of side 2 r round (x, y), or on a way that crosses it as the
   *                 crow flies: how many, in `out`. Where they are on it, stageAt and ways.mjs know
   *   again(id)     after a change of theirs; when somebody is gone, for them and for whom they lived with
   */
  function timetable(ids) {
    const FIELDS = 6, index = new Map(ids.map((id, i) => [id, i]));
    let days = [];
    const of = (day) => days.find((t) => t.day === day);
    const open = (day) => { const t = { day, done: 0, first: new Int32Array(ids.length), count: new Uint8Array(ids.length), n: 0, rows: new Int16Array(ids.length * 12 * FIELDS) }; days.push(t); return t; };
    function write(t, i) {
      const id = ids[i], stages = drowned(id) ? [] : cut(get(id), t.day, changes(id)).filter((s) => !s.inside), need = (t.n + stages.length) * FIELDS;
      if (need > t.rows.length) { const more = new Int16Array(Math.ceil(need * 1.2)); more.set(t.rows); t.rows = more; }
      t.first[i] = t.n; t.count[i] = stages.length;
      for (const { from, to, place: b, start: a = b } of stages) {
        t.rows.set([from / MIN - t.day * NIGHT, to / MIN - t.day * NIGHT, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)], t.n++ * FIELDS);
      }
    }
    return {
      ready: (day) => of(day)?.done === ids.length,
      step(ms, n = 8) {
        const day = Math.floor(ms / DAY);
        if (days.some((t) => t.day !== day && t.day !== day + 1)) days = days.filter((t) => t.day === day || t.day === day + 1);
        let t = of(day) ?? open(day);
        if (t.done === ids.length) t = of(day + 1) ?? open(day + 1);
        searches = n;
        try { for (; searches > 0 && t.done < ids.length; searches -= 4, t.done++) write(t, t.done); } catch (e) { if (e !== PAUSE) throw e; } // goes on in the next frame, with the ways found so far
        searches = Infinity;
      },
      near(x, y, r, ms, out) {
        const t = of(Math.floor(ms / DAY)), minute = mod(ms, DAY) / MIN;
        let n = 0;
        if (t) for (let i = 0, { rows } = t; i < t.done; i++) for (let k = t.first[i] * FIELDS, end = k + t.count[i] * FIELDS; k < end; k += FIELDS) {
          if (minute < rows[k] || minute >= rows[k + 1]) continue;
          if (x >= rows[k + 2] - r && x <= rows[k + 4] + r && y >= rows[k + 3] - r && y <= rows[k + 5] + r) out[n++] = ids[i];
          break; // one place at a time
        }
        return n;
      },
      again(id) { const i = index.get(id); memories.forEach((kept) => kept.clear()); for (const t of days) if (i < t.done) write(t, i); },
      get bytes() { return days.reduce((sum, t) => sum + t.rows.byteLength + t.first.byteLength + t.count.byteLength, 0); },
    };
  }

  return { freeDays: (who) => self(who).free, goalOf, dayOf, stageAt, wayOf, outdoors: (who, ms) => !stageAt(who, ms).inside, sayStage, timetable };
}
