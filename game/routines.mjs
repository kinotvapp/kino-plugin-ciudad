// What everybody does with their day (no DOM, no GL). A pure function of who they are, the map and the clock: nothing is stored.
//
// createRoutines({ places, ways, stops, riders, person, drowned, changes })
//   ways: createWays; stops: the ones it was made with; riders: who goes by the TransmiKino (riders.mjs). person(id) -> whoIs, asked once for each.
//   drowned(id) -> bool. changes(id) -> what happened to somebody (see dayOf) or null: then all that is said here counts with it.
//
//   dayOf(who, day, changed)   the stages that fill the day's 24 hours, one after another, all in whole game minutes; not to be changed:
//     { from, to (clock.ms), what, key, place, inside, with, start, for }
//     what     sleep, home, near (outside their own door: key of NEAR), breakfast, lunch, supper, work (key "front": outside, at the door of
//              the shop or their own; "kids": in a park with the children they look after), break, like (key of HOBBIES),
//              goal (key of ERRANDS), visit, host, party (a birthday), cv, queue, wait, police, held, ward (in hospital); between two places: way, bus
//     place    { kind, name, x, y, zone }: a workplace of places.mjs, a home, or "away": where they leave the map for a job it lacks
//     inside   not to be seen from the street
//     with     the id of whom they are with all that time, on the way too: two together have one way. Of a visit, the other one
//     host     of a party: whose birthday it is
//     start    of a way or a bus: where it begins; `for`: what they are going to
//     changed  { what: "robbed" | "hurt" | "free" | "ward", at, since }, in clock.ms: robbed, to the police or home; hurt, home; free, at the
//              station from `since` until `at` and then home; ward, the same at the hospital. The next day is as always
//     simple   true while their day is not worked out yet (see timetable): asleep, at home or at work, without the ways
//   stageAt(who, ms), outdoors(who, ms)    here a stage is whole, also over midnight
//   askWay(who, stage)         of a stage "way", { run(states), way }, as ways.ask: once run says so, `way` is theirs from `from` to `to`.
//   wayOf(who, stage)          the same at once: it may take 10 ms on a PC
//   freeDays(who)              the days of a fortnight they do not work, 0 its first Monday
//   goalOf(who, day)           { key, place, from, until, with, why: { es, en } } or null: something they really do that day
//   inPatio(who, ms, stage?)   out in their patio then: { from, to, key: of YARD }, or null
//   culto(who)               is the church they go to the Pentecostal one?
//   sayStage(who, ms, { spoken })  { es, en }: "Va para el Cine Kino con su esposo", spoken "Voy para..."
//   timetable(ids)             who is outdoors near a place, for everybody at once: at the end. Once there is one nobody is worked out
//                              when asked for, only by its step()
//
// A life day goes from waking up to waking up, at home both times, and may run past midnight. It is a list of anchors, what has its
// hour, put in one by one where they and their trips fit (`slot`): so nothing overlaps and nobody jumps. Then `fill` does the rest.
import { YEAR, yearDayOf } from "./calendar.mjs";
import { hash, personId, sectorOf } from "./citizens.mjs";
import { HOBBIES, SHIFTS, SHOWS, hobbyOn, likesOf, mealsOf } from "./needs.mjs";
import { HOURS, spansOf } from "./prices.mjs";
import { drain } from "./loading.mjs";
import { BEATS, BUYS, CINEMA_FAR, CROWDS, COFFEE, CULTO, ERRANDS, FRONT, HABITS, INDOORS, LENT, LIKES, LIKE_FAR, MEALS, MY_WAY, NEAR, ROUNDS, SAY, WORK, YARD } from "./routines-data.mjs";

const MIN = 1000, DAY = 1440 * MIN, CELL = 32;
const WALK = 80, BUS = 160; // units a game minute, out of sight. On screen they walk at half of it, faster when they are late: the streets make up for that
const AT_STOP = 30, RIDE = 5; // of the minutes by bus, so many at most they wait for it at the stop, and so many at least they are on it
const AT_STATION = 50; // minutes: one for a TransmiKino to come, and what they lose at kerbs, and by walking on the screen at half of WALK
const ON_FOOT = 40, FIRST_BUS = 270, LAST_BUS = 1260; // minutes: to and from the stations, about; before half past four there is one bus in an hour and a half, and late in the evening for who works past nine
const NIGHT = 1440, SLEEP = 390, READY = 45; // minutes: midnight; the least they sleep; from bed to the door
const VIEW_X = 368, VIEW_Y = 168; // half a view, world units
const DAWN = 360, DUSK = 1065, LATE = 1320; // when it is light, and until when they are out by their door
const MONTH = 30; // days from one pay day to the next, as in money.mjs
const POLICE_SHIFTS = { day: [360, 1080], night: [1080, 1800] }; // in pairs, twelve hours
const LAST_CLASS = 1320, SOON = 150 * MIN; // let out so little before they get up, that day begins then
const OPEN_AIR = new Set(["park", "plaza", "court", "lake", "jetty", "gym", "playground", "stall", "gasolinera"]);
const REST_AT_WEEKENDS = new Set(["office", "class", "banco", "school", "city-hall", "congress", "health-post"]), DAY_AND_NIGHT = new Set(["hospital", "gasolinera", "airport", "hotel"]);
const WEEKENDS = [5, 6, 12, 13], ALL = Array.from({ length: 14 }, (_, d) => d);
const DRIVES = new Set(["taxi", "airport-taxi", "bus", "school-bus"]);
const WINDOW = { breakfast: [240, 690], lunch: [660, 1020], supper: [1020, 1410] }, LASTS = { breakfast: 25, lunch: 40, supper: 40 };
// How likely they are to go out by their door, by the hour, when they have been in for a while.
const OUT = [0, 0, 0, 0, 0, 0.3, 0.5, 0.7, 0.9, 0.95, 0.95, 0.95, 0.8, 0.8, 0.95, 0.95, 0.95, 0.9, 0.85, 0.75, 0.6, 0.35, 0, 0];

const markOf = (text) => [...text].reduce((n, ch) => Math.imul(n ^ ch.codePointAt(0), 0x01000193), 0x811c9dc5);
const hobbies = new Map(HOBBIES.map((h) => [h.key, h])), errands = new Map(ERRANDS.map((e) => [e.key, { ...e, mark: markOf(e.key) }]));
const mod = (n, m) => (n % m + m) % m;
const roll = (a, b, salt) => hash(hash(1, a, salt), b, salt + 1) / 2 ** 32; // 0 to 1; salts from 100 on: the others have those before
const between = (from, span, a, b, salt) => from + Math.floor(roll(a, b, salt) * span);
const same = (a, b) => a.x === b.x && a.y === b.y;
const cells = (a, b) => (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) / CELL;
const nearest = (list, a) => list.length === 0 ? null : list.reduce((best, q) => cells(a, q) < cells(a, best) ? q : best);
const atLeast = (a, b) => cells(a, b) * CELL / BUS; // minutes: as the crow flies, all the way by bus
const inOrder = (a, b) => a.from - b.from || a.to - b.to;
const hoursOf = (kind, thing) => Array.isArray(HOURS[kind]) ? HOURS[kind] : HOURS[kind]?.[thing];
const openFor = (place, thing, from, to) => { const h = hoursOf(place.kind, thing ?? place.sells); return !h || (from >= h[0] && to <= h[1]); };
const isOpenIn = (place, [from, to]) => openFor(place, null, mod(from, NIGHT), mod(from, NIGHT) + to - from);
const byNight = (shift) => !!shift && shift[1] > NIGHT;
const CALLS = new Set(["visit", "host"]), calls = (a) => CALLS.has(a.what), together = (a, b) => a.with != null && a.with === b.with && !calls(a) && !calls(b);
const PAUSE = Symbol("no more searches in this frame");

export function createRoutines({ places, ways, stops = [], riders = null, person, drowned = () => false, changes = () => null }) {
  // ---- Who and where
  const folk = new Map(), homePlace = (h) => ({ kind: "home", name: null, x: h.x, y: h.y, zone: h.zone, own: h.door, yard: !!h.exit?.yard }); // own: which of the doors on that bit of pavement
  // What a day needs of whoIs, kept for good: the rest of it is several times as much.
  function keep({ id, sex, age, first, last, spouse, pet, job, lives, traits }) {
    const officer = places.officerOf(id), door = places.homeOf(id), at = places.postOf(id) ?? cartOf(id), rounds = ROUNDS[officer ? "police" : job.key];
    const post = at && { ...at, zone: places.zoneAt(at.x, at.y)?.key }, works = job.kind === "work" || job.kind === "study";
    const p = { id, sex, age, first, last, spouse, pet, job, lives, traits, officer, post, works, rounds, home: homePlace(door), house: door.kind === "house" };
    p.lead = Math.min(id, (officer ? officer.partner : spouse) ?? id); // whose dice the two share
    p.kind = officer ? null : post?.kind ?? (rounds ? null : job.place); // of the place they work at: its hours and days are theirs
    p.say = officer ? "police" : rounds ? job.key : job.at === "home" ? "home" : DRIVES.has(job.key) ? job.key.replace("airport-", "") : job.kind === "study" ? "study" : job.key === "nanny" ? "nanny" : post ? "place" : "away"; // key of WORK
    p.open = !!FRONT[job.key] && !rounds; // half of their work is in sight
    p.habits = habitsOf(p);
    p.free = restOf(p);
    p.rise = Math.round(mealsOf(p, 0).breakfast.at / MIN) - 30;
    folk.set(id, p);
    return p;
  }
  // Who sells and has no stall of their own: one of the carts of what they sell, lent to two at most, who take turns as at a stall. The
  // carts with nobody go first, each to the one it is nearest to in the order of the ids; who finds none sells as if there were no carts.
  let lent = null;
  function cartOf(id) {
    if (!lent) {
      lent = new Map();
      const crews = new Map(places.workplaces().filter((w) => w.cart).map((w) => [w, []]));
      for (const other of LENT) {
        const door = places.homeOf(other), list = [...crews.keys()], empty = list.filter((w) => !crews.get(w).length);
        const cart = door && !places.postOf(other) && pick(empty.length ? empty : list.filter((w) => crews.get(w).length < 2), door, door, other, 100, Infinity);
        if (cart) crews.get(cart).push(other);
      }
      for (const [cart, crew] of crews) crew.forEach((other, turn) => lent.set(other, { ...cart, turn: [turn, crew], address: { es: `en ${cart.name.es}`, en: `at ${cart.name.en}` } }));
    }
    return lent.get(id) ?? null;
  }
  // Four or five things to do by their door, theirs for good, two of them good for the evening too.
  function habitsOf({ id, age, house }) {
    const may = Object.entries(HABITS).filter(([, h]) => (!h.ages || (age >= h.ages[0] && age <= h.ages[1])) && (!h.house || house)).map(([key]) => key).sort((a, b) => roll(markOf(a) ^ id, 0, 118) - roll(markOf(b) ^ id, 0, 118));
    const late = may.filter((key) => !HABITS[key].light).slice(0, 2);
    return [...late, ...may.filter((key) => !late.includes(key))].slice(0, 4 + (hash(1, id, 118) & 1));
  }
  const get = (id) => folk.get(id) ?? keep(person(id)), self = (who) => folk.get(who.id) ?? keep(who);
  const mateOf = (p) => p.spouse != null && !drowned(p.spouse) ? get(p.spouse) : null;
  // Of the same block: the ones they visit.
  function blockOf(p) {
    const { sx, sy } = sectorOf(p.id);
    return p.block ??= [0, 1, 2, 3].map((slot) => personId(sx, sy, slot)).filter((id) => id !== p.id && id !== p.spouse && places.homeOf(id));
  }

  // Where others go: a stall is bought at from its `buyers`, never from the seller's cell.
  let posts = null;
  const isPost = (q) => (posts ??= new Set(places.workplaces().filter((w) => w.kind !== "stall").map((w) => `${w.x},${w.y}`))).has(`${q.x},${q.y}`);
  const asSeen = (w) => w.kind === "stall" ? w.buyers.filter((q) => !isPost(q)).map(({ x, y }) => ({ ...w, x, y })) : [w];
  const squareOf = new Map();
  let byKind = null, doors = null;
  function placesOf(kind, thing) {
    if (!byKind) {
      byKind = new Map();
      for (const w of places.workplaces().flatMap(asSeen)) {
        const list = byKind.get(w.kind) ?? byKind.set(w.kind, []).get(w.kind);
        if (!list.some((q) => same(q, w))) list.push(w);
      }
      // A big square is many spots of one name: they choose the square, then a spot.
      const plazas = byKind.get("plaza") ?? [], squares = new Map();
      for (const w of plazas) (squares.get(w.name?.es) ?? squares.set(w.name?.es, []).get(w.name?.es)).push(w);
      byKind.set("plaza", [...squares.values()].map((spots) => { const all = spots.reduce((a, b) => (b.cells ?? 0) > (a.cells ?? 0) ? b : a); const square = spots.length > 1 ? { ...all, spots } : all; if (square.spots) for (const w of spots) squareOf.set(w, square); return square; }));
    }
    const list = byKind.get(kind) ?? [];
    return thing ? list.filter((w) => !w.sells || w.sells === thing) : list;
  }
  const homes = () => doors ??= places.homes.map(homePlace);

  // How many people a place outdoors has room for: one on two cells where they play, one on three elsewhere. The day has its parts, and in
  // each a draw lets in as many as there is room for of those who would come then (CROWDS); an errand has half the luck of a like. Who
  // is refused may try another hour.
  const theirs = new Map(), ONE_IN = 4, PART = 100, FULL = 0.62, ERRAND = 0.4;
  let living = null, open_ = null;
  // Those in one view of 23 x 10.5 cells share its room: what is seen at once is what counts.
  function roomFor(q) {
    open_ ??= Object.keys(CROWDS).flatMap((kind) => placesOf(kind)).filter((o) => o.cells !== undefined);
    const shared = open_.filter((o) => Math.abs(o.x - q.x) <= VIEW_X && Math.abs(o.y - q.y) <= VIEW_Y).length || 1;
    return Math.max(2, Math.floor(Math.min(12, q.cells / (q.kind === "court" ? 3 : 4)) / shared));
  }
  const everybody = () => living ??= places.living().filter((p) => p.home);
  function letsIn(spot, id, day, minute, keen = 1) {
    const q = squareOf.get(spot) ?? spot, share = q.cells === undefined ? null : CROWDS[q.kind], weekend = mod(day, 7) > 4 ? 1 : 0;
    if (!share) return true;
    const key = `${q.kind} ${weekend}`;
    let count = theirs.get(key);
    if (!count) { // from one in four of the people: it is an estimate
      theirs.set(key, count = new Map());
      for (const p of everybody().filter((_, i) => i % ONE_IN === 0)) { const own = pick(placesOf(q.kind), p.home, weekend || !p.post ? p.home : p.post, p.id, 120, 100); if (own) count.set(own, (count.get(own) ?? 0) + ONE_IN); }
    }
    const part = Math.floor(mod(minute, NIGHT) / PART), come = (count.get(q) ?? 0) * (share[weekend][part - 4] ?? 5) / 1000;
    return roll(hash(1, q.x, q.y) ^ id, day * 16 + part, 174) * come < roomFor(q) * FULL * keen;
  }

  // A stall serves a few at a time: of those for whom it is the one of its goods, a draw lets in so many each half hour.
  const STALL_ROOM = 90, fans = new Map();
  function servedAt(q, id, day, minute, times = 1) {
    if (q.kind !== "stall") return true;
    if (!fans.has(q.sells)) {
      const count = new Map();
      for (const p of everybody().filter((_, i) => i % ONE_IN === 0)) { const own = pick(placesOf("stall", q.sells), p.home, p.post ?? p.home, p.id, 120, 100); if (own) count.set(own.key, (count.get(own.key) ?? 0) + ONE_IN); }
      fans.set(q.sells, count);
    }
    return roll(hash(1, q.x, q.y) ^ id, day * 48 + Math.floor(mod(minute, NIGHT) / 30), 214) * (fans.get(q.sells).get(q.key) ?? 0) < STALL_ROOM * times; // a meal is not refused so easily
  }

  // The least out of the way from a to b, with some luck of each place's own: they do not all go to the same one, and a new one only
  // takes those it wins. null when there is none within `far` cells. day: for a spot of a big square, another each day.
  function pick(list, a, b, id, salt, far, { not = null, day = null, open = null } = {}) {
    const straight = cells(a, b);
    let best = null, least = Infinity;
    for (const q of list) {
      const out = (cells(a, q) + cells(q, b) - straight) / 2;
      if (out > far || (not && same(q, not)) || (open && !isOpenIn(q, open))) continue;
      const luck = (out + 8) * (0.5 + roll(hash(1, q.x, q.y), id, salt));
      if (luck < least) { least = luck; best = q; }
    }
    return best?.spots && day !== null ? best.spots[Math.floor(roll(id, day, 172) * best.spots.length)] : best;
  }

  // From a to b for somebody: { min, box } on foot, or by bus { min, times, on, off, boxes }, its four parts (on foot, at the stop, the ride, on foot) and two stops; box: the
  // ground a way covers, when that is more than its ends say. A search is what a day costs most: they come back by the streets they
  // went, and what was asked for the day being made and the one before is kept, without the ways.
  const cellOf = ({ x, y }) => Math.floor(y / CELL) * 512 + Math.floor(x / CELL), HERE = { min: 0 }, NEVER = { min: Infinity }, KEPT = 60000;
  const isBack = (a, b) => cellOf(a) > cellOf(b) && a.kind !== "street"; // whichever is asked first. Out in a street no way may end
  let trips = new Map(), before = new Map(), states = Infinity, idle = Infinity, asked = null; // states: how many more may be looked at now
  const turnOver = () => { before = trips; trips = new Map(); };
  function trip(a, b, id, pair = false) { // pair: two go together, by the ways of `id`, and never by a line
    if (same(a, b)) return HERE;
    const line = pair ? null : lineTrip(a, b, id);
    if (line) return line;
    const [from, to] = isBack(a, b) ? [b, a] : [a, b], key = (cellOf(from) * 262144 + cellOf(to)) * 16384 + id;
    let t = trips.get(key);
    if (t) return t;
    t = before.get(key);
    if (!t) {
      if (states <= 0) throw PAUSE;
      if (asked?.key !== key) asked = { key, ask: ways.ask(from, to, id), done: false };
      if (!look()) throw PAUSE;
      t = found(asked.ask.trip);
      asked = null;
    }
    if (trips.size >= KEPT) turnOver();
    trips.set(key, t);
    return t;
  }
  // To work or home again by a line, or null: { min, ride (of riders.mjs), on, off, first, last (the ways on foot), wait }.
  const station = ({ x, y }) => ({ kind: "station", name: null, x, y });
  function lineTrip(a, b, id) {
    const p = folk.get(id), ride = p?.rides && p.work && (same(a, p.home) && same(b, p.work.place) ? p.rides.there : same(a, p.work.place) && same(b, p.home) ? p.rides.back : null);
    if (!ride) return null;
    if (ride.trip) return ride.trip;
    const on = station(ride.on), off = station(ride.off), first = trip(a, on, id), last = trip(off, b, id), wait = same(a, on) ? 0 : AT_STATION; // from the portal they come in the bus
    if (first.times || last.times || first.min + last.min === Infinity) return p.rides = null; // no way there on foot
    return ride.trip = { min: first.min + wait + ride.min + last.min, ride, on, off, first, last, wait };
  }
  // Whether they go to work by a line: by day, alone, from home to one place and back, or out of town (riders.mjs); null when they do not.
  const inTown = (p) => p.say !== "away" && !!p.post && !DRIVES.has(p.job.key);
  function commuteOf(p) {
    if (p.commute === undefined) {
      const [from, to] = hoursAt(p), way = riders && p.works && !p.officer && !p.rounds && !p.post?.turn && p.job.at !== "home" && to <= LAST_BUS ? riders.commute(p.home, inTown(p) ? p.post : null) : null;
      p.commute = way && from - way.there.min - AT_STATION - ON_FOOT >= FIRST_BUS ? way : null;
    }
    return p.commute;
  }
  // Goes on with the search under way, as far as this frame may. Whether it is done.
  const STRIDE = 40;
  function look() {
    if (states === Infinity) asked.done = asked.ask.run(Infinity);
    while (!asked.done && states > 0) { const n = Math.min(STRIDE, states); states -= n; asked.done = asked.ask.run(n); }
    return asked.done;
  }
  function found(w) {
    if (!w?.first || (w.ride && !w.last)) return NEVER;
    const last = (units, pace) => Math.ceil(units / pace), spot = (way, units) => { const { x, y } = ways.alongWay(way, units); return { kind: "stop", name: null, x, y }; };
    const boxOf = (way) => {
      const a = spot(way, 0), b = spot(way, Infinity), box = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)], own = box.join();
      for (let d = 96; d < way.length; d += 96) { const { x, y } = spot(way, d); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
      return box.join() === own ? undefined : box;
    };
    if (!w.ride) return { min: Math.max(1, last(w.first.length, WALK)), box: boxOf(w.first) };
    const [a, b] = [w.first, w.last].map((way) => last(way.length, WALK)), ride = last(w.ride, BUS), wait = Math.max(0, Math.min(AT_STOP, ride - RIDE)), times = [a, wait, ride - wait, b]; // a, b: 0 when they live at the stop
    return { min: times.reduce((n, t) => n + t), times, on: spot(w.first, Infinity), off: spot(w.last, 0), boxes: [boxOf(w.first), boxOf(w.last)] };
  }
  const minutes = (a, b, id, pair) => trip(a, b, id, pair).min;
  const walker = (p, other) => other == null ? p.id : Math.min(p.id, other); // each has their own streets; two together, the lower id's

  // ---- Work
  // The police in pairs, by shift: { lead, beat, shift }, those of one beat together. A pair rests two days a week, by turns with the
  // others; where a beat has only one, a pair of the beat that has most walks it on those days.
  let squads = null;
  function squadsOf(shift) {
    if (!squads) {
      squads = { day: [], night: [] };
      for (const id of places.officers()) { const o = places.officerOf(id); if (o && id <= (o.partner ?? id)) squads[o.shift].push({ lead: id, beat: o.beat }); }
      for (const list of Object.values(squads)) {
        list.sort((a, b) => (a.beat < b.beat ? -1 : a.beat > b.beat ? 1 : a.lead - b.lead));
        list.forEach((q, i) => { q.rest = [2 * i % 7, (2 * i + 1) % 7]; });
      }
    }
    return squads[shift];
  }
  function beatOn(p, day) {
    const list = squadsOf(p.officer.shift), rests = (q) => q.rest.includes(mod(day, 7)), of = (beat) => list.filter((q) => q.beat === beat), beats = [...new Set(list.map((q) => q.beat))];
    const most = beats.reduce((a, b) => of(b).length > of(a).length ? b : a);
    const alone = beats.filter((beat) => of(beat).every(rests)), free = of(most).filter((q) => !rests(q)), k = free.findIndex((q) => q.lead === p.lead);
    return k >= 0 && k < Math.min(alone.length, free.length - 1) ? alone[k] : p.officer.beat;
  }
  const mine = (p, ground) => { if (!p.officer) return ground; const own = ground.filter((q) => q.kind !== "police" && mayWalk(p, q)); return own.length >= 8 ? own : ground; };
  // Two pairs of police at most in one view: the ground is cut in blocks of four views, each for two of the pairs that may walk it.
  function mayWalk(p, q) {
    const zone = q.zone, here = squadsOf(p.officer.shift).filter((s) => (BEATS[s.beat] ?? [s.beat]).includes(zone)).map((s) => s.lead);
    const k = here.indexOf(p.lead), block = hash(1, Math.floor(q.x / (4 * VIEW_X)), Math.floor(q.y / (4 * VIEW_Y)));
    return k < 0 || here.length <= 2 || (k - block % here.length + here.length) % here.length < 2;
  }
  const grounds = new Map();
  function groundOf(beat) {
    const zones = BEATS[beat] ?? [beat];
    return grounds.get(beat) ?? grounds.set(beat, places.workplaces().filter((w) => w.kind !== "building" && zones.includes(w.zone) && (w.kind !== "stall" || w.cart)).flatMap(asSeen)).get(beat); // not the stalls: they close before a night round does
  }

  // Where they work: { place, inside }. For those who go from house to house also `around`, the houses; the police have their beat.
  function workOf(p) {
    if (p.work) return p.work;
    const { post, rounds } = p, reached = (place) => place && minutes(p.home, place, p.id) < Infinity ? place : p.home;
    if (p.officer) {
      const ground = groundOf(p.officer.beat), first = homePlace(places.homeOf(p.lead)); // the same for both
      return p.work = { place: reached(post ?? ground.find((w) => w.kind === "plaza") ?? pick(ground, first, first, p.lead, 100, Infinity)), inside: false };
    }
    if (rounds) {
      const place = reached(post ?? pick(homes(), p.home, p.home, p.id, 100, rounds.far, { not: p.home }));
      return p.work = { place, around: homes().filter((q) => cells(place, q) <= rounds.far && !same(q, p.home)), inside: !!rounds.inside };
    }
    if (p.job.at === "home") return p.work = { place: p.home, inside: true };
    if (inTown(p) && reached(post) === post) { p.rides = commuteOf(p); return p.work = { place: post, inside: !OPEN_AIR.has(post.kind) }; }
    // What the map has not: they leave by a portal, or by the nearest stop, and are out of sight until they are back.
    p.rides = inTown(p) ? null : commuteOf(p);
    const { x, y } = p.rides?.there.off ?? reached(nearest(stops, p.home));
    return p.work = { place: { kind: "away", name: null, x, y, zone: places.zoneAt(x, y)?.key }, inside: true };
  }

  function restOf(p) {
    const { kind, hours, at } = p.job, n = hash(1, p.lead, 102), twice = (days) => days.flatMap((d) => [d, d + 7]).sort((a, b) => a - b);
    // Two at a stall take turns by day: one rests while the other sells. Who is alone there rests as anybody.
    const [turn, crew] = p.post?.turn ?? [], other = crew?.find((id) => id !== p.id);
    if (other !== undefined && !drowned(other)) return ALL.filter((day) => day % 2 !== turn % 2);
    if (kind === "seeking") return WEEKENDS;
    if (!p.works) return ALL;
    if (p.post?.kind === "plaza") return ALL.filter((day) => day % 2 !== p.id % 2); // in the open at a square: every other day
    if (p.officer) return twice(squadsOf(p.officer.shift).find((q) => q.lead === p.lead)?.rest ?? [n % 7, (n + 1) % 7]);
    if (hours === "night" || DAY_AND_NIGHT.has(p.kind)) return twice([n % 7, (n + 1) % 7]); // two a week, by turns
    if (kind === "study" || at === "home" || REST_AT_WEEKENDS.has(p.kind)) return WEEKENDS;
    return [n % 5, n % 5 + 7, n & 64 ? 6 : 13];
  }
  const isFree = (p, day) => (p.was && day <= p.was[0] ? p.was[1] : p.free).includes(mod(day, 14)); // was: [last day of the old turns, them]

  // Their shift of a day, [from, to] in minutes, within the hours of the place; null when they do not work.
  function shiftOf(p, day) {
    if (!p.works || isFree(p, day)) return null;
    if (p.shift) return p.shift;
    if (p.post?.turn) return p.shift = hoursOf("stall", p.post.sells); // the stall's whole day, the turns being by day
    return p.shift = hoursAt(p);
  }
  function hoursAt(p) {
    let [from, to] = (p.officer ? POLICE_SHIFTS : SHIFTS)[p.job.hours] ?? SHIFTS.day;
    const hours = hoursOf(p.kind, p.job.key);
    if (hours) { from = Math.max(from, hours[0]); to = Math.min(to, hours[1]); }
    if (p.job.kind === "study") to = Math.min(to, LAST_CLASS);
    return [from, to];
  }
  const toWork = (p) => minutes(p.home, workOf(p).place, p.id), fromWork = (p) => minutes(workOf(p).place, p.home, p.id);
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
  const mealOf = (p, day, name) => { const m = mealsOf(p, day)[name]; return { ...m, day, at: Math.round((m.at - day * DAY) / MIN) }; };

  function lay(p, parts) {
    let t = 0;
    return parts.map(({ dur, ...it }, i) => {
      if (i) t += minutes(parts[i - 1].place, it.place, walker(p, together(parts[i - 1], it) ? it.with : null), together(parts[i - 1], it));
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
  // rough: what it would be as the crow flies, without looking for any way.
  function slot(p, list, laid, want, [lo, hi], rough = false) {
    const { place } = laid[0], last = laid.at(-1), dur = last.to, off = (start) => Math.abs(start - want), gaps = [];
    // The start in a gap, given what a trip takes; null when they do not fit. sure: with no waiting about when there is no time to go home
    // meanwhile: at once from where they were, or as late as the next thing lets them.
    const start = ([a, b], far, sure) => {
      const from = Math.max(lo, a.to + far(a.place, place)), until = Math.min(hi, b.from - dur - far(last.place, b.place));
      if (!(from <= until)) return null;
      const at = Math.min(until, Math.max(from, want)), short = (x, y, free) => free > 0 && !same(x, p.home) && !same(y, p.home) && free < far(x, p.home) + far(p.home, y) + 40;
      if (!sure) return at;
      const start = short(a.place, place, at - from) ? from : short(last.place, b.place, until - at) ? until : at;
      // Rather not at all than standing about for more than an hour.
      const before = start - a.to - far(a.place, place), after = b.from - start - dur - far(last.place, b.place);
      return short(a.place, place, before - 60) || short(last.place, b.place, after - 60) ? null : start;
    };
    for (let i = 1; i < list.length; i++) {
      const gap = [list[i - 1], list[i]], s = start(gap, atLeast);
      if (s !== null) gaps.push([...gap, off(s), s]);
    }
    if (rough) return gaps.length ? gaps.reduce((a, b) => b[2] < a[2] ? b : a)[3] : null;
    // The most promising first, so that few ways are searched for.
    let best = null;
    for (const gap of gaps.sort((a, b) => a[2] - b[2])) {
      if (best !== null && gap[2] >= off(best)) break;
      const s = start(gap, (a, b) => minutes(a, b, p.id), true);
      if (s !== null && (best === null || off(s) < off(best))) best = s;
    }
    return best;
  }
  function put(list, laid, from) {
    for (const { hours, ...a } of laid) list.push({ ...a, from: a.from + from, to: a.to + from, closes: hours?.[1] });
    list.sort(inOrder);
  }
  // Puts the parts where they fit, the one marked `main` as near to `want` as it can be, if there is room for them there at that hour.
  // Whether they did.
  function add(p, list, parts, want, day = null, on = day) {
    const laid = lay(p, parts), main = laid.find((a) => a.main) ?? laid[0], start = want - main.from, open = mayStart(laid), room = (from) => from !== null && letsIn(main.place, p.id, day, from + main.from, main.what === "like" ? 1 : ERRAND);
    if (day !== null && main.place.cells !== undefined && !room(slot(p, list, laid, start, open, true))) return false; // before any way is looked for
    const from = slot(p, list, laid, start, open);
    if (from === null || (day !== null && !room(from)) || !servedAt(main.place, p.id, on ?? 0, from + main.from, main.what in MEALS ? 3 : 1)) return false;
    put(list, laid, from);
    return true;
  }
  // The same for two people with one start: the best for one of them, or `want`, or up to four hours from it by quarters of an hour; null if none.
  function meet(p, list, laid, q, other, theirs, want) {
    const [lo, hi] = mayStart(laid), own = [slot(p, list, laid, want, [lo, hi]), slot(q, other, theirs, want, [lo, hi])]; // when one of them would come without waiting
    for (let k = -2; k <= 32; k++) {
      const start = k < 0 ? own[k + 2] : want + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 15;
      if (start !== null && start >= lo && start <= hi && slot(p, list, laid, start, [start, start]) !== null && slot(q, other, theirs, start, [start, start]) !== null) return start;
    }
    return null;
  }

  // The shop a meal is bought at, near where they are; null for at home.
  const tableFor = (p, m, near, salt, far) => m.place === "home" ? null : pick(placesOf(m.place, m.thing), near, near, p.id, salt, far);

  // A shift at one place: lunch near it, or at home when that is near, or there; and a few minutes outside now and then. Those who work at
  // home go out more: for a coffee, to the shop, to a bench, by their door. Some trades are half in sight, by turns of about an hour; and
  // those who look after children take them to the park twice.
  const ERRANDS_AT_HOME = [["coffee"], [], ["groceries", "bread"], ["bench"]]; // at each of their pauses, by turns; or by the door
  function shiftAt(p, day, [from, to]) {
    const { place, inside } = workOf(p), home = p.say === "home", airs = inside && place.kind !== "away", open = p.open && airs, out = [], used = [];
    let t = from, k = 0, turn = 0, walks = 0;
    const work = (until) => {
      while (until > t) {
        let end = open ? t + between(50, 30, p.id, day * 32 + turn, 168) : until;
        if (until - end < 20) end = until;
        const seen = open && (turn++ + p.id + day) % 2 === 0;
        out.push(at("work", place, t, end, seen ? { inside: false, key: "front" } : { inside }));
        t = end;
      }
    };
    // Somewhere near and back, when there is time before `end`; whether they went.
    function stepOut(kinds, far, dur, end, what, more, hours, to) {
      const spot = to ?? pick(kinds.flatMap((kind) => placesOf(kind)), place, place, p.id, 176, far), go = spot ? minutes(place, spot, p.id) : Infinity;
      if (go > far / 2 || t + 2 * go + dur > end - 10 || !openFor(spot, null, t + go, t + go + dur) || (hours && (t + go < hours[0] || t + go + dur > hours[1])) || (what === "goal" && !to && !letsIn(spot, p.id, day, t + go, ERRAND)) || !servedAt(spot, p.id, day, t + go)) return false;
      out.push(at(what, spot, t + go, t + go + dur, more));
      t += 2 * go + dur;
      return true;
    }
    // A break may be a few minutes at a stall close by.
    function stallBreak(dur, end) {
      if (roll(p.id, day * 16 + k, 204) >= STOP) return false;
      const stall = stallNear(place, place, 8, p.id, day);
      return !!stall && stepOut([], 16, between(5, 6, p.id, day, 206), end, "break", { inside: false, ...buying(stall) }, hoursOf("stall", stall.sells), stall);
    }
    function outside(dur, end) {
      if (p.say === "nanny" && walks < 2 && stepOut(["playground", "park"], 40, 60, end, "work", { inside: false, key: "kids" })) { walks++; return; }
      if (!home) { if (stallBreak(dur, end)) return; out.push(at("break", place, t, t + dur, { inside: place.kind === "market" })); t += dur; return; }
      const some = ERRANDS_AT_HOME[k] ?? [], key = some[(day + p.id) % some.length];
      if (key && stepOut(errands.get(key).kinds, 25, 20, end, "goal", { key, n: 0 }, errands.get(key).hours)) return;
      const stage = near(p, day, t, t + dur, k, used);
      if (stage) { out.push(stage); t += dur; }
    }
    const until = (end) => {
      const every = home ? 75 : 105;
      for (; airs && end - t > every + 50; k++) { // the most that one turn of work and air takes
        work(t + between(k || home ? every - 20 : 20, k || home ? 40 : every, p.id, day * 16 + k, 108)); // the first break at any time
        outside(between(home ? 18 : 12, 12, p.id, day * 16 + k, 110), end);
      }
      work(end);
    };
    const m = mealOf(p, day, "lunch");
    if (from <= m.at - 30 && to >= 810) {
      until(Math.max(from + 100, Math.min(to - 90, m.at)));
      const table = place.kind === "away" || p.post?.turn ? null : tableFor(p, m, place, 112, 40) ?? (placesOf(m.place, m.thing).length ? null : p.home), go = table ? minutes(place, table, p.id) : Infinity;
      if (go <= 15 && openFor(table, m.thing, t + go, t + go + 35)) {
        out.push(at("lunch", table, t + go, t + go + 35));
        t += go + 35 + minutes(table, place, p.id);
      } else {
        out.push(at("lunch", place, t, t + 30, { inside })); t += 30;
        if (airs) outside(between(15, 15, p.id, day, 114), to);
      }
    }
    until(to);
    return out;
  }

  // A shift from place to place, that ends where it began. Two officers have the same one: that of the lower id.
  function shiftRound(p, day, [from, to]) {
    const { place, inside, around: houses } = workOf(p), { rounds } = p, mate = p.officer?.partner ?? null, paired = mate !== null && !drowned(mate), lead = p.officer ? get(p.lead) : p;
    const more = paired ? { inside, with: mate } : { inside }, whose = walker(p, paired ? mate : null), go = (a, b) => minutes(a, b, whose, paired), out = [], [least, most] = rounds.stay, spots = (houses ?? mine(p, groundOf(beatOn(p, day)))).filter((q) => mod(day, 7) < 5 || !REST_AT_WEEKENDS.has(q.kind));
    const lunch = mealOf(lead, day, "lunch"), supper = mealOf(lead, day, "supper"), m = from <= lunch.at - 30 && to >= 810 ? lunch : from <= supper.at && to > NIGHT ? supper : null;
    const last = [place]; // they do not go to and fro between two places
    let here = place, t = from, due = m ? Math.max(m.at, from + 90) : Infinity;
    for (let k = 0; ; k++) {
      let end = Math.min(to - (same(here, place) ? 0 : go(here, place) + least), between(t + least, most - least, lead.id, day * 64 + k, 116));
      out.push(at("work", here, t, end, same(here, place) && here.door ? { ...more, inside: true } : more)); // at their station they report in, indoors
      if (end >= due && to - end > 90) {
        due = Infinity;
        const table = tableFor(lead, m, here, 112, 25), far = table ? go(here, table) : Infinity, eats = far <= 10 && openFor(table, m.thing, end + far, end + far + 35);
        out.push(eats ? at(m.meal, table, end + far, end + far + 35, { with: more.with }) : at(m.meal, here, end, end + 30, more));
        if (eats) here = table;
        end = out.at(-1).to;
      }
      // The next one: near, open for as long as they are there, and on foot. When the police have none near, the nearest of their beat.
      const open = [end, end + most + 30];
      let next = p.job.key === "delivery" && k & 1 ? place : null;
      for (let j = 0; !next && j < 3; j++) {
        const q = pick(spots.filter((x) => !last.some((y) => same(x, y))), here, here, lead.id, 200 + day * 64 + k + j * 100003, rounds.far, { not: here, open });
        if (q && !trip(here, q, whose).times) next = q;
      }
      // Never one that closes before they leave it: the way there may be long.
      const stays = (q) => isOpenIn(q, [end + go(here, q), end + go(here, q) + most + (due < Infinity ? 40 : 0)]);
      if (p.officer && !(next && stays(next))) {
        const back = (q) => last.some((y) => same(q, y)); // where they have just been, when there is nothing else
        const nearby = (list) => list.filter((q) => !same(q, here) && isOpenIn(q, open)).sort((a, b) => back(a) - back(b) || cells(here, a) - cells(here, b)).slice(0, 4).find(stays);
        next = nearby(spots) ?? pick(groundOf(beatOn(p, day)).filter((q) => q.kind !== "police" && !back(q) && stays(q)), here, here, lead.id, 230 + day * 64 + k, Infinity, { not: here }); // by their luck, so the pairs do not all meet at the one open door
      }
      const far = next ? go(here, next) : Infinity;
      if (end + far + 2 * least + (next ? go(next, place) : 0) > to) { // no time for another
        const back = end + go(here, place);
        if (back < to) out.push(at("work", place, back, to, place.door ? { ...more, inside: true } : more)); // where they began is theirs to be in
        return out;
      }
      t = end + far; here = next;
      last.push(next);
      if (last.length > 3) last.shift();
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
    if (shift) list.push(...(p.rounds ? shiftRound : shiftAt)(p, day, shift));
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

  // Mass is heard at the nearest church to home, of either sort.
  const churchOf = (p) => nearest([...placesOf("church"), ...placesOf("iglesia")], p.home);
  // The hours a part there may have that day, the nearest to `want` first: the Pentecostal church has two on Sundays.
  const spansAt = (place, day, hours, want) => place.kind !== "iglesia" ? [hours]
    : spansOf(place.kind, null, day).sort((a, b) => Math.abs(a[0] - want) - Math.abs(b[0] - want));

  // The parts of a like, a list for each hour a film begins, the nearest to `want` first; [] when no such place is near enough to the way from a to b.
  // away: an outing to a park, a court or a square of another neighbourhood, when theirs had no room.
  function likeParts(p, key, a, b, want, day, id = p.id, away = false) {
    const h = hobbies.get(key), film = key === "cinema", [dur, , also = []] = LIKES[key];
    const list = () => [h.place, ...also].flatMap((kind) => placesOf(kind, h.thing));
    const place = away ? pick(list().filter((q) => (q.cells !== undefined || q.kind === "stall") && q.zone !== p.home.zone), a, b, id, 196 + mod(day, 7), 2 * LIKE_FAR, { day }) : h.place === "home" ? p.home : pick(key === "mass" ? [churchOf(p)].filter(Boolean) : list(), a, b, id, 120, film ? CINEMA_FAR : LIKE_FAR, { day });
    if (!place) return [];
    if (!film) return spansAt(place, day, h.hours, want).map((hours) => [part("like", place, dur, hours, { key, main: true })]);
    return [...SHOWS].sort((s, t) => Math.abs(s - want) - Math.abs(t - want)).map((s) => [part("queue", place, 15, undefined, { key, inside: false }), part("like", place, dur, [s, s + dur], { key, main: true })]);
  }
  // When they would like to: at the hour of needs.mjs. Where there is only room for some, the hours they try: all over a day off, each from
  // another one on; else about that one, later, before it, and before going to work.
  function hoursOfLike(id, h, key, day, free) {
    const at = h ? Math.round((h.from - day * DAY) / MIN) : 660, luck = (n, salt) => Math.floor(roll(id, day, salt) * n);
    const { place } = hobbies.get(key);
    if (place === "home" || key === "cinema") return [at];
    if (place === "stall") return Array.from({ length: 6 }, () => 0).map((_, i) => 610 + Math.floor(roll(id, day * 8 + i, 178) * 440));
    if (!OPEN_AIR.has(place)) return [at, at + 90, at - 90, at + 180, at - 180, at + 270];
    if (free) { const first = luck(8, 178); return Array.from({ length: 8 }, (_, i) => 430 + (first + i) % 8 * PART + luck(60, 170)); }
    const turn = luck(3, 178), later = [0, 80, 160].map((_, i, all) => all[(i + turn) % 3]);
    return [...later, -90, 240, 390 - at, 330 - at].map((x) => at + x);
  }
  function errandParts(p, e, day, a, b, id = p.id, wants = null) {
    const list = e.key === "mass" ? [churchOf(p)].filter(Boolean) : e.kinds.flatMap((kind) => placesOf(kind)), place = pick(e.elsewhere ? list.filter((q) => q.zone !== p.home.zone) : list, a, b, id, 122 + mod(day, 5) * 2, e.far, { day });
    if (wants && place?.cells !== undefined && !wants.some((want) => letsIn(place, id, day, want, ERRAND))) return [];
    // The way there may be much longer than it looks, on the hillside.
    return place && (minutes(a, place, id) <= e.far * 0.6 || minutes(b, place, id) <= e.far * 0.6) ? spansAt(place, day, hoursOf(place.kind, place.sells) ?? e.hours, wants?.[0] ?? 660)
      .map((hours) => [part(e.what ?? "goal", place, e.dur, hours, { key: e.key, n: Math.floor(roll(id, day, 128) * e.does.length), main: true })]) : [];
  }
  // One of the errands there is a place for, by luck: another place only changes the day of those it wins. null when there is none. On pay day
  // it is most often the bank or the shopping.
  function draw(p, id, day, salt, fits) {
    const pay = mod(day, MONTH) === 0;
    let best = null, least = Infinity;
    for (const e of errands.values()) {
      if ((e.days && (e.days === "week") !== mod(day, 7) < 5) || (e.ages && (p.age < e.ages[0] || p.age > e.ages[1])) || !fits(e)) continue;
      if (e.key === "visit" ? !blockOf(p).length : !e.kinds.some((kind) => placesOf(kind).length)) continue;
      const luck = -Math.log(roll(e.mark ^ id, day, salt) + 1e-12) / (pay && e.pays ? e.w * 6 : e.w);
      if (luck < least) { least = luck; best = e; }
    }
    return best;
  }

  // ---- Birthdays: a small party at home some time from three to ten, with their partner if they can, and one to five neighbours, who bring
  // theirs. { from, to, paired, guests: id -> the id of whom they come with, or null }, or null when there is no hour for it.
  const PARTY = 120, turns = (id, day) => yearDayOf(id) === mod(day, YEAR);
  const party = lately(32, (p, day) => {
    const mate = mateOf(p);
    if (!turns(p.id, day) || (mate && mate.id < p.id && turns(mate.id, day))) return null; // born on one day: one party
    const laid = lay(p, [part("party", p.home, PARTY, [900, 1350])]), mine = framed(p, day).list, want = 900 + between(0, 6, p.id, day, 188) * 60;
    let from = mate ? meet(p, mine, laid, mate, framed(mate, day).list, laid, want) : null;
    const paired = from !== null;
    from ??= slot(p, mine, laid, want, mayStart(laid));
    if (from === null) return null;
    const guests = new Map(), room = between(1, 5, p.id, day, 180), called = (q) => !!q && q.id !== p.id && q.id !== p.spouse && !guests.has(q.id) && !turns(q.id, day) && !(q.spouse != null && turns(q.spouse, day)) && !hostsOf(q, day).some((h) => h < p.id && party(get(h), day)?.guests.has(q.id));
    const comes = (q, other) => { const { start, laid } = calling(q, other, p.home, from); return slot(q, framed(q, day).list, laid, start, [start, start]) !== null; };
    for (const id of nearIds(p.id).filter((id) => id !== p.id && !drowned(id) && places.homeOf(id)).sort((a, b) => roll(a, day, 180) - roll(b, day, 180))) {
      if (guests.size >= room) break;
      const q = get(id), other = mateOf(q);
      if (!called(q)) continue;
      if (called(other) && comes(q, other) && comes(other, q)) { guests.set(id, other.id); guests.set(other.id, id); } else if (comes(q, null)) guests.set(id, null);
    }
    return { from, to: from + PARTY, paired, guests };
  });
  // Going to a party that begins at `from`: { start, laid }; two of a home leave together and come back together.
  function calling(q, other, home, from) {
    const there = part("party", home, PARTY), touch = part("home", q.home, 0), laid = lay(q, other ? [touch, there, touch].map((x) => ({ ...x, with: other.id })) : [there]);
    return { start: from - laid[other ? 1 : 0].from, laid };
  }
  // The people of the blocks around, by their ids; and whose birthday they or their partner may be asked to that day.
  function nearIds(id) {
    const { sx, sy } = sectorOf(id), out = [];
    for (let y = Math.max(0, sy - 1); y <= sy + 1; y++) for (let x = Math.max(0, sx - 1); x <= Math.min(63, sx + 1); x++) for (let slot = 0; slot < 4; slot++) out.push(personId(x, y, slot));
    return out;
  }
  const hostsOf = (p, day) => [...new Set([p.id, p.spouse ?? p.id].flatMap(nearIds))].filter((id) => turns(id, day) && id !== p.id && id !== p.spouse && !drowned(id) && places.homeOf(id)).sort((a, b) => a - b);
  const celebrated = lately(64, (p, day) => {
    const f = framed(p, day), mate = mateOf(p), own = party(p, day), theirs = mate && party(mate, day), list = [...f.list];
    if (own) list.push(at("party", p.home, own.from, own.to, { key: "birthday", host: p.id, with: own.paired ? mate.id : undefined }));
    else if (theirs?.paired) list.push(at("party", p.home, theirs.from, theirs.to, { key: "birthday", host: mate.id, with: mate.id }));
    else for (const id of hostsOf(p, day)) {
      const q = party(get(id), day);
      if (!q?.guests.has(p.id)) continue;
      const { start, laid } = calling(p, q.guests.get(p.id) === null ? null : mate, get(id).home, q.from);
      put(list, laid.map((x) => x.what === "party" ? { ...x, key: "birthday", host: id } : x), start);
      break;
    }
    return { ...f, feast: list.find((a) => a.what === "party") ?? null, list: list.sort(inOrder) };
  });

  // What the two of a home do together, from what both have free: a like they share, or an errand. Out of their door and back in at the
  // same minutes: { laid, from }, or null. Asked with the lower id.
  const outing = lately(64, (a, day) => {
    const b = mateOf(a), weekend = mod(day, 7) > 4, off = isOff(a, day) && isOff(b, day), ha = hobbyOn(a, day), hb = hobbyOn(b, day), shared = ha && ha.key === hb?.key ? ha.key : null;
    const e = !shared && !(weekend && ha && hb) && roll(a.id, day, 130) < (weekend ? 0.6 : 0.2) ? draw(a, a.id, day, 132, (x) => x.pair && (off || !x.off)) : null;
    if (!shared && !e) return null;
    const wants = shared ? hoursOfLike(a.id, ha, shared, day, off) : e.at ? [e.at] : weekend ? [0, 150, -150].map((x) => between(570, 420, a.id, day, 134) + x) : [1110, 1200], home = part("home", a.home, 0);
    const mine = celebrated(a, day).list, theirs = celebrated(b, day).list;
    for (const want of wants) for (const parts of shared ? likeParts(a, shared, a.home, a.home, want, day) : errandParts(a, e, day, a.home, a.home)) {
      const laid = lay(a, [home, ...parts, home].map((x) => ({ ...x, with: b.id }))), main = laid.find((x) => x.main);
      const from = meet(a, mine, laid, b, theirs, laid, (shared === "cinema" ? main.hours[0] : want) - main.from);
      if (from !== null && letsIn(main.place, a.id, day, from + main.from, (shared ? 1 : ERRAND) / 2)) return { laid, from }; // two at once
    }
    return null;
  });
  const isOff = (p, day) => !p.works || isFree(p, day);
  const coupled = lately(64, (p, day) => {
    const f = celebrated(p, day), mate = mateOf(p), o = mate && outing(p.id < mate.id ? p : mate, day);
    if (!o) return { ...f, out: null };
    const list = [...f.list];
    put(list, o.laid.map((a) => ({ ...a, with: mate.id })), o.from);
    return { ...f, list, out: list.find((a) => a.main) };
  });

  // The errand of the day, whether or not it will fit: one of ERRANDS, "cv" or null.
  const drawn = lately(128, (p, day) => {
    const off = isOff(p, day);
    if (p.job.kind === "seeking" && mod(day, 7) < 5 && roll(p.id, day, 136) < 0.65) return "cv";
    return roll(p.id, day, 138) < (off || mod(day, MONTH) === 0 ? 0.97 : hobbyOn(p, day) ? 0.4 : 0.8) ? draw(p, p.id, day, 140, (x) => off || !x.off) : null;
  });
  // When they would rather go: after work, or before it when it begins late.
  const wantOf = (p, day, shift, salt) => !shift ? between(510, 210, p.id, day, salt) : byNight(shift) ? 930 : shift[0] < 780 ? shift[1] + between(10, 110, p.id, day, salt) : between(540, 120, p.id, day, salt);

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
      out.push(part("cv", next, between(12, 14, p.id, day + k, 146), hoursOf(next.kind, next.sells) ?? [480, 1080], { key: "cv", main: !k }));
      here = next;
    }
    return out;
  }

  // Then their own things, the most important first; all but supper and the errands.
  const daily = lately(64, (p, day) => {
    const { shift, end, latest, list: base, out, feast } = coupled(p, day), list = [...base], { home } = p, free = !shift, e = drawn(p, day), v = visit(p, day);
    const post = shift && workOf(p).place, work = post && post.kind !== "away" ? post : home, did = (key) => list.findLast((a) => a.main && a.key === key), find = (key) => list.find((a) => a.key === key);
    let goal = feast ?? out;

    for (const [from, to, guest] of guestsOf(p, day)) list.push(at("host", home, from, to, { key: "visit", with: guest }));
    if (v) { list.push(at("visit", v.host.home, v.from, v.to, { key: "visit", with: v.host.id })); goal ??= list.at(-1); }
    list.sort(inOrder);
    if (e === "cv") for (let parts = cvParts(p, day); parts.length; parts.pop()) if (add(p, list, parts, between(540, 60, p.id, day, 148))) { goal ??= did("cv"); break; }

    // The like of the day, at one hour or another, or another of theirs when there is no place for them. Whoever has a free day in the week keeps the one of the weekend for it.
    const h = hobbyOn(p, day), likes = likesOf(p), first = h?.key ?? (p.works && free && mod(day, 7) < 5 ? likes.weekend : null);
    function like(key) {
      if (key === "dog" && !hasDog(p, day)) return false;
      const bought = key === "cooking" ? find("groceries") : null;
      return [false, true].some((away) => hoursOfLike(p.id, h, key, day, free).some((want) => likeParts(p, key, home, work, want, day, p.id, away).some((parts) => {
        const main = parts.at(-1);
        if (bought) main.hours = [Math.max(main.hours[0], bought.to), main.hours[1]];
        return add(p, list, parts, key === "cinema" ? main.hours[0] : want, day);
      })));
    }
    const liked = first && out?.what !== "like" ? [...new Set([first, ...likes.weekdays, likes.weekend])].find(like) : out?.what === "like" ? out.key : null;
    if (liked && (free || !e)) goal ??= did(liked);

    // On a day off they get out of the block, before anything else is settled.
    if (free && !out && e !== "cv" && roll(p.id, day, 182) < 0.85) { const got = errand(p, day, list, free, work, between(870, 120, p.id, day, 184), 186, null, (x) => x.off); goal ??= got; }
    if (!byNight(shiftOf(p, day - 1))) eat(p, list, "breakfast", mealOf(p, day, "breakfast"), WINDOW.breakfast, work);
    eat(p, list, "lunch", mealOf(p, day, "lunch"), WINDOW.lunch, home);
    return { shift, end, latest, list, goal, free, work, wants: e && e !== "cv" && !(e.key === "visit" && v) ? e : null, idle: !!first && !liked && !e };
  });

  function eat(p, list, name, m, hours, near) {
    if (list.some((a) => a.what === name)) return;
    const lunch = name === "breakfast" && list.find((a) => a.what === "lunch"), by = (to) => lunch ? Math.min(to, lunch.from) : to;
    const table = tableFor(p, m, near, 150, 40), open = table && hoursOf(table.kind, m.thing);
    if (table && minutes(near, table, p.id) <= 20 && add(p, list, [part(name, table, 30, open ? [Math.max(hours[0], open[0]), by(Math.min(hours[1], open[1]))] : [hours[0], by(hours[1])])], m.at, null, m.day)) return;
    const at_home = (dur, hours_) => add(p, list, [part(name, p.home, dur, [hours_[0], by(hours_[1])])], m.at);
    at_home(LASTS[name], hours) || at_home(LASTS[name], [hours[0] - 90, hours[1] + 60]) || at_home(15, [hours[0] - 120, hours[1] + 120]); // or they go without
  }
  // An errand; when it is too far, has no room or does not fit, the next one they would have drawn. The anchor it is now, or undefined.
  function errand(p, day, list, free, work, want, salt, first, fits = () => true) {
    const no = new Set(["visit", ...list.map((a) => a.key)]), next = () => draw(p, p.id, day, salt, (x) => !no.has(x.key) && (free || !x.off) && fits(x)), cooks = list.find((a) => a.key === "cooking");
    if (list.some((a) => a.what === "lunch")) no.add("lunch");
    for (let x = first && !no.has(first.key) ? first : next(), k = 0; x && k < 4; k++, x = next()) {
      const wants = [0, 120, -120].map((later) => (x.at ?? want) + later), found = errandParts(p, x, day, p.home, work, p.id, wants).some((parts) => {
        const [part] = parts;
        if (cooks && x.key === "groceries") part.hours = [part.hours?.[0] ?? 0, Math.min(part.hours?.[1] ?? Infinity, cooks.from)];
        return (part.place.cells === undefined ? [wants[0]] : wants).some((want) => add(p, list, parts, want, day));
      });
      if (found) return list.findLast((a) => a.main && a.key === x.key);
      no.add(x.key);
    }
  }

  // One short stop a day at a stall a few cells off what they are out for; flowers for whom they are going to see.
  const STOP = 0.3;
  let stallList = null, lonely = null;
  const buying = (stall) => ({ key: "buy", n: stall.sells });
  function stallNear(a, b, far, id, day, sells) {
    stallList ??= placesOf("stall");
    return pick(stallList.filter((q) => sells ? q.sells === sells : q.sells !== "flowers"), a, b, id, 208 + mod(day, 7), far);
  }
  function stopAtStall(p, day, list) {
    if (list.some((a) => a.key === "buy")) return;
    const stop = (stall, want) => !!stall && add(p, list, [part("goal", stall, between(5, 6, p.id, day, 206), hoursOf("stall", stall.sells), { ...buying(stall), main: false })], want, null, day);
    const seen = list.find((a) => a.what === "visit" || (a.what === "party" && a.host !== p.id));
    if (seen && stop(stallNear(p.home, seen.place, 60, p.id, day, "flowers"), seen.from - 30)) return;
    stallList ??= placesOf("stall");
    // On a day off, a walk to a stall farther away: some stand where nobody lives.
    if (!list.some((a) => a.what === "work") && roll(p.id, day, 216) < 0.5) {
      lonely ??= stallList.filter((q) => places.homes.filter((h) => cells(h, q) <= 30).length < 40); // few pass by: these are walked to
      const near = (list) => list.filter((q) => cells(p.home, q) <= 110), alone = near(lonely), around = alone.length ? alone : near(stallList), far = around[Math.floor(roll(p.id, day, 218) * around.length)];
      const [open, shut] = far ? hoursOf("stall", far.sells) : [0, 0]; // while it is open: coffee is sold in the morning
      if (stop(far, between(open + 60, shut - open - 90, p.id, day, 212))) return;
    }
    if (roll(p.id, day, 210) >= STOP) return;
    const out = list.filter((a) => a.place.kind !== "home" && a.what !== "work" && a.what !== "break");
    for (const a of out) if (stop(stallNear(a.place, a.place, 14, p.id, day), a.to)) return;
  }

  function planned(p, day) {
    const own = daily(p, day), { shift, end, latest, free, work } = own, list = [...own.list], mate = mateOf(p), supper = mealOf(p, day, "supper");
    let { goal } = own;
    // Two of a home have supper together, when both are in.
    if (mate) {
      const [a, b] = p.id < mate.id ? [p, mate] : [mate, p], m = mealOf(a, day, "supper"), theirs = daily(mate, day).list, laid = lay(p, [part("supper", p.home, LASTS.supper, WINDOW.supper)]);
      if (![m, mealOf(b, day, "supper")].some((x) => x.place !== "home") && ![list, theirs].some((l) => l.some((x) => x.what === "supper"))) {
        const from = p === a ? meet(a, list, laid, b, theirs, laid, m.at) : meet(a, theirs, laid, b, list, laid, m.at);
        if (from !== null) put(list, laid.map((x) => ({ ...x, with: mate.id })), from);
      }
    }
    eat(p, list, "supper", supper, WINDOW.supper, p.home);
    if (byNight(shift)) add(p, list, [part("breakfast", p.home, 20)], shift[1]); // back from the night, before bed: tomorrow's

    const go = (...how) => { const got = errand(p, day, list, free, work, ...how); goal ??= got; };
    if (own.wants || own.idle) go(wantOf(p, day, shift, 152), 140, own.wants);
    if (free) for (let k = 0; k < 3; k++) if (roll(p.id, day * 4 + k, 154) < 0.9) go(between([880, 1090, 560][k], 120, p.id, day, 158 + k * 100), 156 + k * 100);

    stopAtStall(p, day, list);

    const dinner = list.find((a) => a.what === "supper"), late = list.findIndex((a) => a.key === "groceries" && a.n === 1 && dinner && a.from > dinner.from);
    if (late >= 0) list[late] = { ...list[late], n: 0 }; // what is bought after supper is not for it
    return { list, end, latest, goal };
  }

  // ---- From anchors to stages, in minutes of the life day
  // By their door for a while, at something they have not done yet that day (`used`); null when it is too early, too late or there is nothing left.
  function near(p, day, from, to, k, used) {
    const minute = mod(from, NIGHT), until = minute + to - from, hour = Math.floor(minute / 60), dawn = minute >= DAWN, light = dawn && until <= DUSK;
    if (hour < 5 || until > LATE) return null;
    const dog = dawn && (hour < 10 || hour === 12 || hour === 13 || hour > 16) && used.filter((key) => key === "dog").length < 2 && hasDog(p, day + Math.floor(from / NIGHT)) && roll(p.id, day * 128 + k, 190) < 0.6;
    const left = dog ? ["dog"] : p.habits.filter((key) => { const h = HABITS[key]; return !used.includes(key) && (dawn || key === "door") && (light || !h.light) && minute >= (h.from ?? 0) && until <= (h.to ?? NIGHT); });
    if (!left.length) return null;
    const key = left[Math.floor(roll(p.id, day * 128 + k, 192) * left.length)];
    used.push(key);
    // Half of the times, whoever has a patio spends in it what they would by their door (yards.mjs): indoors to the street.
    if (p.home.yard && Object.hasOwn(YARD, key) && roll(p.id, day * 128 + k, 191) < 0.5) return at("near", p.home, from, to, { key, inside: true, yard: true });
    return at("near", p.home, from, to, { key, inside: false });
  }
  // At home and awake: a good while in, a while out, never out twice running.
  function atHome(p, day, out, from, to, used) {
    for (let t = from, k = Math.floor(from / 15); t < to; k++) {
      const seed = day * 128 + k, last = out.at(-1), goes = to - t >= 15 && last?.what !== "near" && roll(p.id, seed, 194) < OUT[mod(Math.floor(t / 60), 24)];
      const span = between(goes ? 35 : 25, goes ? 40 : 35, p.id, seed, 196), until = to - t - span < 12 ? to : t + span, stage = goes ? near(p, day, t, until, k, used) : null;
      if (stage) out.push(stage);
      else if (last?.what === "home" && last.to === t) last.to = until;
      else {
        const before = out.findLast((s) => s.what === "home")?.n, n = Math.floor(roll(p.id, seed, 198) * INDOORS.length);
        out.push(at("home", p.home, t, until, { n: n === before ? (n + 1) % INDOORS.length : n }));
      }
      t = until;
    }
  }
  function travel(p, out, a, b, from) {
    const other = together(a, b) ? b.with : undefined, t = trip(a.place, b.place, walker(p, other), other !== undefined), back = isBack(a.place, b.place), ends = back ? { from: b.place, to: a.place } : { from: a.place, to: b.place };
    const round = p.rounds && b.what === "work" && (a.what === "work" || (a.what in MEALS && !same(a.place, p.home))), goal = { what: b.what, key: round ? "round" : b.key, n: b.n, place: b.place, with: b.with, host: b.host };
    const leg = (what, start, place, dur, half, box) => { if (dur) out.push({ what, start, place, from, to: from += dur, inside: what === "bus", with: other, trip: { ...ends, half, back }, box, for: goal }); };
    if (t.ride) {
      const { ride, on, off } = t, foot = (start, place, { min, box }, more) => { const turned = isBack(start, place); if (min) out.push({ what: "way", start, place, from, to: from += min, inside: false, with: undefined, trip: { from: turned ? place : start, to: turned ? start : place, half: 0, back: turned }, box, for: goal, ...more }); };
      foot(a.place, on, t.first);
      if (t.wait) out.push({ what: "stop", start: on, place: on, from, to: from += t.wait, inside: false, with: undefined, for: goal, ride });
      out.push({ what: "bus", start: t.wait ? on : a.place, place: t.last.min ? off : b.place, from, to: from += ride.min, inside: true, with: undefined, for: goal, ride });
      foot(off, b.place, t.last, { off: ride });
      return;
    }
    if (!t.times) { leg("way", a.place, b.place, t.min, 0, t.box); return; }
    const [on, off] = back ? [t.off, t.on] : [t.on, t.off], [first, wait, ride, last] = back ? [t.times[3], t.times[1], t.times[2], t.times[0]] : t.times, half = back ? 1 : 0, stop = first ? on : a.place;
    leg("way", a.place, on, first, half, t.boxes[half]);
    if (wait) out.push({ what: "stop", start: stop, place: stop, from, to: from += wait, inside: false, with: other, for: goal });
    leg("bus", stop, last ? off : b.place, ride);
    leg("way", off, b.place, last, 1 - half, t.boxes[1 - half]);
  }
  function askWay(who, { trip: { from, to, half, back }, with: other }) {
    const ask = ways.ask(from, to, walker(who, other)), out = {
      way: null,
      run(states) {
        if (!ask.run(states)) return false;
        const way = (half ? ask.trip?.last : ask.trip?.first) ?? null; // null: shut in, by a car Kino left across a door
        out.way = back && way ? { cells: [...way.cells].reverse(), length: way.length } : way;
        return true;
      },
    };
    return out;
  }
  function wayOf(who, stage) { const ask = askWay(who, stage); ask.run(Infinity); return ask.way; }

  // list: anchors, from where they are now to the last thing they do. Then home, to bed at `bed` or once they are there, until `end`.
  // still: at home they stay in.
  function fill(p, day, list, bed, end, still = false) {
    const out = [], home = at("home", p.home, 0, 0), far = (a, b) => minutes(a, b, p.id), used = list.filter((a) => a.what === "near" || a.key === "dog").map((a) => a.key);
    const stay = (from, to) => { if (to <= from) return; if (still) out.push(at("home", p.home, from, to, { n: 0 })); else atHome(p, day, out, from, to, used); };
    const push = (a) => { if (a.to > a.from) out.push(a); };
    list.forEach((a, i) => {
      const next = list[i + 1], b = next?.what === "home" && a.with != null && a.with === p.spouse && !calls(a) ? { ...next, with: a.with } : next; // from what the two did they go home together
      if (!b) { push(a); return; }
      const pair = together(a, b), here = same(a.place, p.home), there = same(b.place, p.home), direct = minutes(a.place, b.place, walker(p, pair ? b.with : null), pair), free = b.from - a.to - direct;
      if (here) { push(a); stay(a.to, b.from - direct); travel(p, out, a, b, b.from - direct); return; }
      if (there) { push(a); travel(p, out, a, free > 0 ? home : b, a.to); stay(a.to + direct, b.from); return; }
      if (free >= 40 && b.from - a.to >= far(a.place, p.home) + far(p.home, b.place) + 40) {
        const in_ = a.to + far(a.place, p.home), leave = b.from - far(p.home, b.place);
        push(a); travel(p, out, a, home, a.to); stay(in_, leave); travel(p, out, home, b, leave);
        return;
      }
      // Early for a stall: they wait where they are, not at a counter that may be shut.
      if (free > 0 && !pair && b.place.kind === "stall") { push(a); out.push(at("wait", a.place, a.to, a.to + free, { inside: false })); travel(p, out, a, b, a.to + free); return; }
      // Too early for the next: they stay a bit longer where they are, if they may.
      const more = free > 0 && !pair && (a.what === "like" || a.what === "goal") ? Math.max(0, Math.min(free, 60, (a.closes ?? Infinity) - a.to)) : 0, to = a.to + more;
      push({ ...a, to }); travel(p, out, a, b, to);
      if (free > more) out.push(at("wait", b.place, to + direct, b.from, { inside: false, with: pair ? b.with : undefined }));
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

  // Where on their way they are at a moment. It may take a search, over several frames.
  const spots = new Map();
  function spotOn(p, s, ms) {
    const key = `${p.id},${ms}`;
    if (!spots.has(key)) {
      if (states <= 0) throw PAUSE;
      if (asked?.key !== key) asked = { key, ask: askWay(p, s), done: false };
      if (!look()) throw PAUSE;
      const { way } = asked.ask, { x, y } = way ? ways.alongWay(way, way.length - (s.to - ms) / MIN * WALK) : s.start ?? s.place;
      asked = null;
      if (spots.size >= 1024) spots.delete(spots.keys().next().value); // whoever is dropped is asked for again and again
      spots.set(key, { kind: "street", name: null, x, y });
    }
    return spots.get(key);
  }
  // The stages of a life day with what happened to them, when it was then and they were not asleep.
  function changedLife(p, day, change) {
    const { stages } = life(p, day), whole = (ms) => Math.floor(ms / MIN) * MIN, inMin = (ms) => (ms - day * DAY) / MIN, ward = change.what === "ward", freed = ward || change.what === "free", upTo = whole(change.at);
    const wakes = stages[0].from, end = stages.at(-1).to, start = freed && upTo < wakes && wakes - upTo < SOON ? upTo : wakes, since = freed ? whole(change.since ?? change.at) : upTo, s = stages.find((x) => since < x.to);
    if (upTo < start || since >= end || (!freed && s.what === "sleep")) return stages;
    const station = (from) => nearest(["police", "police-post"].flatMap((kind) => placesOf(kind)), from), out = stages.filter((x) => x.to <= since);
    let here = s.start ?? s.place, now = Math.max(since, start);
    if (since > s.from) {
      if (s.what === "way") here = spotOn(p, s, since);
      out.push({ ...s, to: since, place: here, ...(ward && s.with != null && s.what !== "visit" && { with: undefined }) }); // carried off alone
    }
    if (freed) {
      here = (ward ? places.workplaces().find((w) => w.kind === "hospital") : station(p.home)) ?? placesOf("plaza")[0] ?? p.home; // the same whichever life day is asked
      now = Math.min(upTo, end);
      if (now > Math.max(since, start)) out.push(at(ward ? "ward" : "held", here, Math.max(since, start), now, { inside: true }));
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
    return [...out, ...inMs(fill(p, day, list, Math.min(bedOf(p), inMin(end) - 60), inMin(end), ward || change.what === "hurt"), day)];
  }

  // ---- What is asked from outside
  // What is told of somebody whose day is not worked out yet: nothing here looks for a way.
  function plain(p, day) {
    const shift = shiftOf(p, day), before = shiftOf(p, day - 1), up = byNight(before) ? 840 : Math.min(p.rise, shift ? shift[0] - READY : NIGHT), bed = byNight(shift) ? NIGHT : Math.max(bedOf(p), shift ? shift[1] + 30 : 0), out = [];
    const post = p.post ?? { ...p.home, kind: "away" }, marks = [0, byNight(before) ? before[1] - NIGHT : 0, up, ...(shift ?? []), bed, NIGHT].map((m) => Math.max(0, Math.min(NIGHT, m))).sort((a, b) => a - b);
    for (let i = 1; i < marks.length; i++) {
      const [from, to] = [marks[i - 1], marks[i]], works = (shift && from >= shift[0] && from < shift[1]) || (byNight(before) && from < before[1] - NIGHT), what = works ? "work" : from < up || from >= bed ? "sleep" : "home", last = out.at(-1);
      if (to <= from) continue;
      if (last?.what === what) { last.to = day * DAY + to * MIN; continue; }
      out.push({ what, place: works ? post : p.home, from: day * DAY + from * MIN, to: day * DAY + to * MIN, inside: true, n: 0, simple: true });
    }
    return out;
  }
  const lived = (p, day, change) => change ? changedLife(p, day, change) : life(p, day).stages;
  // The part of a calendar day of the two life days it has; without what came before `since`, when that is all that is asked.
  function cut(p, day, change, since = -Infinity) {
    const from = day * DAY, to = from + DAY, today = lived(p, day, change), out = [];
    for (const s of today[0].from <= since ? today : [...lived(p, day - 1, change), ...today]) {
      if (s.to > from && s.from < to) out.push(s.from >= from && s.to <= to ? s : { ...s, from: Math.max(from, s.from), to: Math.min(to, s.to) });
    }
    return out;
  }
  const asAlways = lately(128, (p, day) => cut(p, day, null));
  const dayOf = (who, day, changed = changes(who.id)) => {
    const p = self(who);
    try { return changed ? cut(p, day, changed) : asAlways(p, day); } catch (e) { if (e !== PAUSE) throw e; return plain(p, day); }
  };
  function stageAt(who, ms) {
    const p = self(who), day = Math.floor(ms / DAY), change = changes(p.id), of = (list) => list.find((s) => ms < s.to);
    try { const today = lived(p, day, change); return of(ms >= today[0].from ? today : lived(p, day - 1, change)); } catch (e) { if (e !== PAUSE) throw e; return of(plain(p, day)); }
  }

  const doesOf = ({ what, key, n, place }) => key === "mass" && place?.kind === "iglesia" ? CULTO : what === "like" || what === "queue" ? LIKES[key][1] : key === "buy" ? BUYS[n] : errands.get(key)?.does?.[n];
  function goalOf(who, day) {
    const p = self(who), change = changes(p.id);
    let goal, still;
    try {
      ({ goal } = life(p, day));
      // What happened to them since may have come in between.
      still = goal && (!change || lived(p, day, change).some((s) => s.what === goal.what && s.key === goal.key && s.from <= day * DAY + goal.from * MIN && s.to > day * DAY + goal.from * MIN && same(s.place, goal.place)));
    } catch (e) { if (e !== PAUSE) throw e; }
    if (!still) return null;
    const from = day * DAY + goal.from * MIN;
    const { key, place, to } = goal, does = doesOf(goal), other = goal.host ?? (CALLS.has(goal.what) ? goal.with : null), host = other != null ? nameOf(get(other)) : null;
    const [es, en] = goal.what === "party" ? (goal.host === p.id || goal.host === p.spouse ? ["a celebrar el cumpleaños en la casa", "to have a birthday party at home"] : [`al cumpleaños de ${host}`, `to go to ${host}'s birthday`])
      : host ? [`a visitar a ${host}`, `to visit ${host}`] : key === "cv" ? ["a llevar una hoja de vida", "to hand in a CV"] : [`a ${does[0]}`, `to ${does[2]}`];
    return { key, place, from, until: day * DAY + to * MIN, with: goal.with ?? null, why: { es: finish(es, p, 0, false, wordsFor(place, 0)), en: finish(en, p, 1, false, wordsFor(place, 1)) } };
  }

  // ---- In words. i: 0 Spanish, 1 English
  const nameOf = (q) => `${q.first} ${q.last.split(" ")[0]}`;
  function zoneOf(place) { // [in it, of it, itself], in Spanish and in English
    const { es, en } = places.zoneAt(place.x, place.y).name;
    return es === "Centro" ? [["en el Centro", "del Centro", "el Centro"], ["in the Centro", "in the Centro", "the Centro"]] : [[`en ${es}`, `de ${es}`, es], [`in ${en}`, `in ${en}`, en]];
  }
  const wordsFor = (place, i) => ({ o: zoneOf(place)[i][2] });
  const PREPOSITION = { lake: ["junto a", "by"], park: ["en", "in"], plaza: ["en", "in"], court: ["en", "on"] };
  // [at the place, the place]
  function whereOf(p, { what, place, inside }, i) {
    const of = zoneOf(place)[i][1], study = p.job.kind === "study";
    if (place.kind === "home" && same(place, p.home)) return [["en la casa", "la casa"], ["at home", "home"]][i];
    const post = p.work?.place ?? p.post;
    if (what in MEALS && !inside && p.rounds && place.kind !== "stall") return [["en la calle", "la calle"], ["in the street", "the street"]][i];
    if (post && same(place, post) && (what in MEALS || what === "wait")) return study ? [["donde estudia", "clase"], ["at college", "college"]][i] : [["en el trabajo", "el trabajo"], ["at work", "work"]][i];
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

  // Is the one they are said to be with really there?
  const isThere = (id, what, place, ms, me) => { const o = stageAt(get(id), ms); return o.what === what && same(o.place, place) && (me === undefined || o.with === me); };
  function lineOf(p, s, b, free, ms) {
    if (s.what === "stop") return lineOf(p, { ...s, what: "way" }, s.for, free, ms).map((line, i) => `${(s.ride ? SAY.station : SAY.stop)[i]}. ${line}`);
    if (!s.start) {
      if (s.what === "host") return b.with == null ? SAY.home : SAY.host;
      if (s.what === "visit") return isThere(b.with, "host", s.place, ms) ? SAY.visit : SAY.wait;
      if (s.what === "party") return partyLine(p, s, ms);
      return s.what === "work" ? (s.key === "front" ? FRONT[p.job.key] : s.key === "kids" ? WORK.kids.at : WORK[p.say].at) : s.what === "near" ? (s.yard ? YARD : NEAR)[s.key] : s.what === "goal" || s.key === "buy" ? (s.key === "outing" ? SAY.outing : SAY.like) : s.what === "break" && p.job.kind === "study" ? SAY.recess : s.what === "home" && free ? SAY.off : SAY[s.what];
    }
    if (same(b.place, p.home)) return SAY.to_home;
    if (b.what === "work" || (b.what === "break" && b.key !== "buy")) return b.key === "kids" ? WORK.kids.to : b.key !== "round" ? WORK[p.say].to : s.what === "bus" ? SAY.to_round : WORK[p.say].round;
    if (b.what === "visit" || b.what === "cv" || b.what === "police" || b.what === "party") return SAY[`to_${b.what}`];
    return b.what in MEALS ? SAY.to_eat : SAY.to_like;
  }
  function partyLine(p, s, ms) {
    if (s.host === p.id) return SAY.party;
    return s.host === p.spouse ? SAY.party_mate : isThere(s.host, "party", s.place, ms) ? SAY.party_guest : SAY.wait;
  }
  // By bus: "Va en el bus para...", "On the bus to...".
  function byBus(line, i, trunk) {
    const [from, to] = [["[Va/Voy]", `[Va/Voy] en ${trunk ? "TransmiKino" : "el bus"}`], [MY_WAY, `[On the ${trunk ? "TransmiKino" : "bus"}/I'm on the ${trunk ? "TransmiKino" : "bus"}]`]][i];
    return line.startsWith(from) ? to + line.slice(from.length) : `${line}${trunk ? [", en TransmiKino", " by TransmiKino"][i] : [", en el bus", " by bus"][i]}`;
  }
  // Out in the patio (yards.mjs): the stages that are spent there and, for more life in them, some moments of those at home awake
  // by daylight: the day cut in slots, each their own, and by their dice one or none in each. The stages stay as they are: to the
  // street they are indoors.
  // the chance by the hour: a working morning and noon find few at home, the rest of the time many are.
  const SLOT = 60 * MIN, SHORTEST = 30, LONGEST = 60;
  const goes = (ms) => { const hour = ms % DAY / (60 * MIN); return hour >= 11 && hour < 14 || (hour < 11 && ms / DAY % 7 < 5) ? 1 : ms / DAY % 7 >= 5 ? 0.35 : 0.5; };
  function inPatio(who, ms, s = stageAt(who, ms)) {
    const p = self(who);
    if (!p.home.yard) return null;
    if (s.what === "near") return s.yard ? { from: s.from, to: s.to, key: s.key } : null;
    if (!s.inside || s.start || s.what === "sleep" || s.what in MEALS || !same(s.place, p.home)) return null;
    const phase = Math.floor(roll(p.id, 0, 301) * SLOT), n = Math.floor((ms + phase) / SLOT);
    if (roll(p.id, n, 302) >= goes(n * SLOT - phase)) return null;
    const long = (SHORTEST + Math.floor(roll(p.id, n, 303) * (LONGEST - SHORTEST + 1))) * MIN;
    const from = Math.max(n * SLOT - phase + Math.floor(roll(p.id, n, 304) * (SLOT - long)), s.from), to = Math.min(from + long, s.to);
    const day = Math.floor(from / DAY) * DAY;
    if (ms < from || ms >= to || to - from < SHORTEST * MIN || from < day + 420 * MIN || to > day + DUSK * MIN) return null;
    const may = Object.keys(YARD).filter((key) => !HABITS[key].ages || (p.age >= HABITS[key].ages[0] && p.age <= HABITS[key].ages[1]));
    return { from, to, key: may[Math.floor(roll(p.id, n, 305) * may.length)] };
  }
  function sayStage(who, ms, { spoken = false } = {}) {
    const p = self(who), s = stageAt(p, ms), b = s.start ? { ...s.for, inside: true } : s.what === "host" ? { ...s, with: blockOf(p).find((id) => isThere(id, "visit", s.place, ms, p.id)) } : s, mate = mateOf(p), free = p.works && isFree(p, Math.floor(ms / DAY)), out = s.what !== "near" ? inPatio(p, ms, s) : null, line = out ? YARD[out.key] : lineOf(p, s, b, free, ms);
    let beside = false; // together is only said when the other one's day says so too
    if (mate) { const o = stageAt(mate, ms); beside = o.what === s.what && same(o.place, s.place) && (s.with === mate.id ? o.with === p.id : s.what in MEALS); }
    const does = beside && b.key === "coffee" ? COFFEE : doesOf(b), wife = mate?.sex === "f", [es, en] = [0, 1].map((i) => {
      const [there, name] = whereOf(p, b, i), [zone, of] = zoneOf(b.place)[i], doing = does?.[i * 2 + 1] ?? "";
      return finish(s.what === "bus" ? byBus(line[i], i, !!s.ride) : line[i], p, i, spoken, {
        p: there, q: name, z: zone, ...wordsFor(b.place, i), h: i ? `at a house ${zone}` : `en una casa ${of}`, a: p.say === "place" && p.post ? [p.post.address.es, p.post.address.en][i] : "",
        w: !beside ? "" : i ? ` with [{his|her}/my] ${wife ? "wife" : "husband"}` : ` con [su/mi] ${wife ? "esposa" : "esposo"}`, m: i ? `[{his|her}/my] ${wife ? "wife" : "husband"}` : `[su/mi] ${wife ? "esposa" : "esposo"}`,
        n: (b.host ?? (CALLS.has(b.what) ? b.with : null)) != null ? nameOf(get(b.host ?? b.with)) : "", i: b.what in MEALS ? MEALS[b.what][i] : does?.[i * 2] ?? "", g: doing, G: doing && doing[0].toUpperCase() + doing.slice(1), x: INDOORS[s.n ?? 0]?.[i],
      });
    });
    return { es, en };
  }

  /**
   * Who is outdoors near a place, for all `ids` at once, today and tomorrow: only what is outdoors, 12 bytes a stage.
   *   step(ms, n, x, y)  every frame, a bit more: first the day of ms, then the next one, those who live or work near (x, y) first, wherever
   *                 that is by then. n: the states of ways.mjs it may look at; besides, one person is worked out (0.2 ms on a PC), or
   *                 one for every PERSON of n. Of the first day only what is left of it. Behind the title or a black screen 1500: nine
   *                 in ten of those near are there after 30 s of it; then 400 until the first day is ready, and 200 from there on
   *   ready(day)
   *   near(x, y, r, ms, out)  the ids of those who are within the square of side 2 r round (x, y), or on a way whose ground it touches:
   *                 how many, in `out`. Where they are on it, stageAt and askWay know. Who is not worked out yet is not among them
   *   again(id)     after a change of theirs; when somebody is gone, for them and for whom they lived with. Done by the next steps
   */
  function timetable(ids) {
    const FIELDS = 6, PERSON = 400, NEARBY = 16, index = new Map(ids.map((id, i) => [id, i]));
    let days = [], redo = [];
    idle = states = 0;
    const of = (day) => days.find((t) => t.day === day);
    function open(day, ms) {
      const t = { day, since: ms, done: 0, x: undefined, y: undefined, first: new Int32Array(ids.length), count: new Uint8Array(ids.length), n: 0, rows: new Int16Array(ids.length * 12 * FIELDS), order: Uint16Array.from(ids.keys()) };
      days.push(t);
      turnOver();
      return t;
    }
    // Those left, the nearest to (x, y) by their home or their post first.
    const spots = new Map(); // i -> [home, post]
    function sortFor(t, x, y) {
      if (x === undefined || (t.x !== undefined && cells({ x, y }, t) < NEARBY)) return;
      if (!spots.size) for (const { id, home, post } of everybody()) if (index.has(id)) spots.set(index.get(id), [home, post ?? home]);
      const left = t.order.subarray(t.done), here = { x, y }, far = (i) => { const s = spots.get(i); return s ? Math.min(cells(s[0], here), cells(s[1], here)) : 1e4; };
      left.set(Float64Array.from(left, (i) => Math.round(far(i)) * 65536 + i).sort().map((v) => v % 65536)); // numbers sort faster than by a function
      t.x = x; t.y = y;
    }
    function write(t, i) {
      const id = ids[i], stages = drowned(id) ? [] : cut(get(id), t.day, changes(id), t.since).filter((s) => !s.inside), need = (t.n + stages.length) * FIELDS;
      if (need > t.rows.length) { const more = new Int16Array(Math.ceil(need * 1.2)); more.set(t.rows); t.rows = more; }
      t.first[i] = t.n; t.count[i] = stages.length;
      for (const { from, to, place: b, start: a = b, box = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)] } of stages) t.rows.set([from / MIN - t.day * NIGHT, to / MIN - t.day * NIGHT, ...box], t.n++ * FIELDS);
    }
    function* stepping(ms, n = 200, x, y) {
      const day = Math.floor(ms / DAY);
      if (days.some((t) => t.day !== day && t.day !== day + 1)) { days = days.filter((t) => t.day === day || t.day === day + 1); redo = redo.filter((r) => days.includes(r.t)); }
      states = n;
      try {
        if (asked && !look()) return;
        do {
          const today = of(day) ?? open(day, ms), t = today.done < ids.length ? today : of(day + 1) ?? open(day + 1, ms);
          if (t.done < ids.length) sortFor(t, x, y);
          if (redo.length) { write(redo[0].t, redo[0].i); redo.shift(); } else if (t.done < ids.length) { write(t, t.order[t.done]); t.done++; } else return;
          states -= PERSON;
          yield;
        } while (states > 0);
      } catch (e) { if (e !== PAUSE) throw e; } finally { states = idle; } // goes on in the next frame, with what was found so far
    }
    return {
      ready: (day) => of(day)?.done === ids.length && !redo.some((r) => r.t.day === day),
      step(ms, n, x, y) { drain(stepping(ms, n, x, y)); },
      // step in steps, one of them a person, for the loading (loading.mjs): nothing else may ask anything until it is done.
      stepping,
      near(x, y, r, ms, out) {
        const t = of(Math.floor(ms / DAY)), minute = mod(ms, DAY) / MIN;
        let n = 0;
        if (t) for (let i = 0, { rows } = t; i < ids.length; i++) for (let k = t.first[i] * FIELDS, end = k + t.count[i] * FIELDS; k < end; k += FIELDS) {
          if (minute < rows[k] || minute >= rows[k + 1]) continue;
          if (x >= rows[k + 2] - r && x <= rows[k + 4] + r && y >= rows[k + 3] - r && y <= rows[k + 5] + r) out[n++] = ids[i];
          break; // one place at a time
        }
        return n;
      },
      again(id) {
        // Whoever shares a stall or a cart with them rests otherwise now.
        const crew = places.postOf(id)?.turn?.[1] ?? cartOf(id)?.turn[1] ?? [];
        memories.forEach((kept) => kept.clear());
        const today = Math.min(...days.map((t) => t.day)); // the new turns begin tomorrow
        for (const one of new Set([id, ...crew])) {
          const old = folk.get(one);
          folk.delete(one);
          if (old && one !== id && days.length) get(one).was = old.was?.[0] >= today ? old.was : [today, old.free];
          const i = index.get(one);
          if (i !== undefined) for (const t of days) if (!redo.some((r) => r.t === t && r.i === i)) redo.push({ t, i });
        }
      },
      get bytes() { return days.reduce((sum, t) => sum + t.rows.byteLength + t.first.byteLength + t.count.byteLength + t.order.byteLength, 0); },
    };
  }

  /** Is an officer within their shift? False for everybody else. */
  function onDuty(id, ms) { // by id: asked every second of every officer, and who they are is kept here
    const p = get(id);
    if (!p.officer) return false;
    const day = Math.floor(ms / DAY), m = (ms - day * DAY) / MIN, now = shiftOf(p, day), before = shiftOf(p, day - 1);
    return (!!now && m >= now[0] && m < now[1]) || (!!before && m + NIGHT >= before[0] && m + NIGHT < before[1]);
  }

  return { onDuty, freeDays: (who) => self(who).free, goalOf, dayOf, stageAt, askWay, wayOf, outdoors: (who, ms) => !stageAt(who, ms).inside, sayStage, inPatio, timetable, rides: (who) => !!commuteOf(self(who)), culto: (who) => churchOf(self(who))?.kind === "iglesia" };
}
