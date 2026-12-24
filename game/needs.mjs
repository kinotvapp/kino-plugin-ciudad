// Likes, meals, hunger and strength (no DOM, no GL). About citizens everything is a pure function of who they are (whoIs)
// and the clock: nothing is stored per person. Only Kino's body is saved (createBody, at the end).
//
//   HOBBIES                 { key, es, en, done, place, thing, hours [from, to] in minutes, cost, lift 1 to 3, who, w }
//   likesOf(who)            { weekend, weekdays: [a, b] }, three keys; remembered with the who object (do not change it)
//   hobbyOn(who, day)       { key, from, to } in clock.ms, or null
//   mealsOf(who, day)       { breakfast, lunch, supper }, each { meal, at, place ("home" or a shop), thing, price }
//   hunger(who, ms, opts)   0 just eaten to 1 (six hours awake). opts.missed: true, or (meal) => true, for a bought meal they could not pay
//   strength(who, ms, opts) 0.6 to 1.4; 1 is what the fights are balanced for
//   cheer(who, ms, opts)    { key, since } for 8 h after a hobby, or null
//                           opts.did(who, day): the hobby they really did that day, as hobbyOn gives it (people.mjs knows); without it, what they meant to
//   sayLikes, sayHunger, sayCheer -> { es, en }, the last two or null
import { hash } from "./citizens.mjs";
import { priceOf } from "./prices.mjs";

const HOUR = 60000, DAY = 24 * HOUR, MIN = 1000;
const HUNGRY_MS = 6 * HOUR, CHEER_MS = 8 * HOUR, BED = 22.5 * HOUR;
// Meals are rarely more than 7.5 h apart: only an overdue one weakens, so that most fight at 1. Kino's hunger stops at 1, so his starts at 0.7.
const WEAK_FROM = 7.5 * HOUR, WEAK_TO = 10.5 * HOUR, KINO_WEAK_FROM = 0.7;

const hobby = (key, es, en, doneEs, doneEn, place, thing, from, to, lift, w, who = {}) =>
  ({ key, es, en, done: { es: doneEs, en: doneEn }, place, thing, hours: [from * 60, to * 60], cost: priceOf(place, thing), lift, w, who });
// w: how much it is drawn; who: ages and pet rule it out, strata and traits (identity's, in English) make it likelier.
export const HOBBIES = [
  hobby("library", "ir a la biblioteca", "going to the library", "Viene de la biblioteca", "Just back from the library", "library", null, 8, 20, 2, 0.7, { traits: ["curious", "quiet", "dreamy"] }),
  hobby("gym", "ir al gimnasio", "going to the gym", "Viene del gimnasio", "Just back from the gym", "gym", null, 5, 22, 2, 1.3, { ages: [18, 60], traits: ["determined", "ambitious"] }),
  hobby("football", "jugar micro", "playing five-a-side", "Viene de jugar micro", "Just back from a game of five-a-side", "court", null, 6, 22, 3, 1.5, { ages: [18, 52], traits: ["playful"] }),
  hobby("cinema", "ir a cine", "going to the cinema", "Viene de cine", "Just back from the cinema", "cine", "boleta", 14, 24, 2, 1, { strata: [2, 6] }),
  hobby("dog", "sacar a pasear al perro", "walking the dog", "Viene de pasear al perro", "Just back from walking the dog", "park", null, 6, 21, 2, 4, { pet: "dog" }),
  hobby("pigeons", "echarles maíz a las palomas", "feeding the pigeons", "Viene de echarles maíz a las palomas", "Just back from feeding the pigeons", "plaza", null, 7, 18, 1, 1.5, { ages: [40, 99], traits: ["patient", "nostalgic"] }),
  hobby("museum", "ir al museo", "going to museums", "Viene del museo", "Just back from the museum", "museum", null, 9, 17, 2, 0.8, { traits: ["curious", "thoughtful"] }),
  hobby("mass", "ir a misa", "going to mass", "Viene de misa", "Just back from mass", "church", null, 6, 20, 2, 1.15, { ages: [35, 99] }),
  hobby("coffee", "echar un tinto con {un amigo|una amiga}", "having a coffee with a friend", "Viene de echar un tinto con {un amigo|una amiga}", "Just back from a coffee with a friend", "panaderia", "tinto", 8, 20, 2, 1, { traits: ["talkative", "fond of gossip"] }),
  hobby("running", "salir a trotar junto al lago", "running by the lake", "Viene de trotar", "Just back from a run", "lake", null, 5, 20, 2, 1.2, { ages: [18, 62], traits: ["an early riser"] }),
  hobby("dancing", "ir a la rumba del parque", "dancing in the park", "Viene de la rumba en el parque", "Just back from dancing in the park", "park", null, 7, 21, 3, 0.9, { traits: ["cheerful", "fond of parties"] }),
  hobby("cooking", "cocinar para la familia", "cooking for the family", "Acaba de cocinar para la familia", "Has just cooked for the family", "home", null, 9, 21, 2, 0.85, { traits: ["generous", "affectionate"] }),
  hobby("plants", "cuidar las matas", "looking after the plants", "Viene de cuidar sus matas", "Has just been with the plants", "home", null, 6, 20, 1, 1.1, { ages: [30, 99], traits: ["tidy", "calm"] }),
  hobby("chess", "jugar ajedrez en la plaza", "playing chess in the plaza", "Viene de jugar ajedrez", "Just back from a game of chess", "plaza", null, 8, 19, 2, 0.85, { traits: ["inventive", "serious"] }),
  hobby("market", "ir a la plaza de mercado", "shopping at the market", "Viene de la plaza de mercado", "Just back from the market", "market", "fruta", 6, 17, 1, 1.2, { ages: [25, 99], traits: ["practical"] }),
  hobby("series", "ver series en la casa", "watching series at home", "Acaba de ver su serie", "Has just watched a series", "home", null, 6, 24, 1, 0.85),
  hobby("cycling", "montar en cicla", "cycling", "Viene de montar en cicla", "Just back from a bike ride", "park", null, 6, 18, 2, 1.1, { ages: [18, 65] }),
  hobby("tejo", "jugar tejo", "playing tejo", "Viene de jugar tejo", "Just back from a game of tejo", "court", null, 10, 22, 2, 1.5, { ages: [25, 75], strata: [1, 3] }),
  hobby("parques", "jugar parqués", "playing parqués", "Viene de jugar parqués", "Just back from a game of parqués", "home", null, 9, 23, 2, 0.9),
  hobby("guitar", "tocar guitarra", "playing the guitar", "Acaba de tocar guitarra", "Has just been playing the guitar", "home", null, 9, 21, 2, 0.75, { traits: ["sentimental", "dreamy"] }),
  hobby("knitting", "tejer", "knitting", "Viene de tejer un rato", "Has just been knitting", "home", null, 8, 21, 1, 1.1, { ages: [30, 99], traits: ["patient"] }),
  hobby("icecream", "salir a comer helado", "going out for ice cream", "Viene de comer helado", "Just back from an ice cream", "stall", "ice-cream", 10, 18, 1, 1),
];
const byKey = new Map(HOBBIES.map((h) => [h.key, h]));

const roll = (a, b, salt) => hash(hash(1, a, salt), b, salt + 1) / 2 ** 32; // 0 to 1
const mod = (n, m) => (n % m + m) % m;

const may = (h, who) => (!h.who.ages || (who.age >= h.who.ages[0] && who.age <= h.who.ages[1])) && (!h.who.pet || who.pet?.kind === h.who.pet);
function weight(h, who, own) {
  const s = who.lives?.stratum, [from, to] = h.who.strata ?? [1, 6];
  const likely = own && h.who.traits && who.traits?.some((t) => h.who.traits.includes(t.en));
  return h.w * (likely ? 2 : 1) * (s < from || s > to ? 0.3 : 1);
}
// Each hobby draws for itself and the luckiest wins, by weight.
function draw(who, key, list, own) {
  let best = null, least = Infinity;
  list.forEach((h) => {
    const luck = -Math.log(roll(key, HOBBIES.indexOf(h), 50) + 1e-12) / weight(h, who, own);
    if (luck < least) { least = luck; best = h; }
  });
  return best.key;
}
// Married, two times in three: the weekend one is drawn for the home, from what both may do (nothing that goes by age).
const together = (who) => who.spouse != null && roll(Math.min(who.id, who.spouse), 0, 52) < 2 / 3;
const weekendKey = (who) => together(who) ? Math.min(who.id, who.spouse) : who.id;

// Shifts in minutes of a working or study day (identity's job.hours; films at 15:00, 18:00 and 21:00 as in films.mjs).
export const SHIFTS = { morning: [360, 840], day: [480, 1020], afternoon: [840, 1140], evening: [1110, 1410], night: [1320, 1800] };
const PREFER = { morning: 15 * 60, day: 18 * 60, afternoon: 10 * 60, evening: 10 * 60, night: 17 * 60 };
export const SHOWS = [15 * 60, 18 * 60, 21 * 60];

// The minute an hour of it starts on a week or weekend day, or null when their shift leaves no room.
function startOf(h, who, weekend) {
  const kind = who.job?.kind ?? "work", working = !weekend && (kind === "work" || kind === "study");
  const hours = working ? who.job?.hours ?? "day" : null, shift = SHIFTS[hours], [open, close] = h.hours;
  const clear = (from, to, s) => s + 60 <= from || s >= to;
  const free = (s) => s >= open && s + 60 <= close && (!shift || clear(shift[0], shift[1], s) && clear(shift[0] - 1440, shift[1] - 1440, s));
  const wants = working ? PREFER[hours] ?? 18 * 60 : weekend && (kind === "work" || kind === "study") ? 11 * 60 : 10 * 60; // no job, as at home
  if (h.key === "cinema") return SHOWS.find((s) => s >= wants && free(s)) ?? SHOWS.find(free) ?? null;
  const start = Math.max(open, Math.min(close - 60, wants));
  return free(start) ? start : null;
}

// What has been worked out of somebody, kept as long as their whoIs is: it is asked a few times a second.
const known = new WeakMap();
function of(who) {
  let k = known.get(who);
  if (!k) known.set(who, k = { likes: null, times: null, meals: new Map(), hobbies: new Map() });
  return k;
}
function keep(map, day, make) {
  let v = map.get(day);
  if (v === undefined) {
    if (map.size >= 2) map.delete(map.keys().next().value); // today and the day after are all that is asked of everybody
    map.set(day, v = make());
  }
  return v;
}

export const likesOf = (who) => of(who).likes ??= drawLikes(who);
function drawLikes(who) {
  const mine = HOBBIES.filter((h) => may(h, who)), week = mine.filter((h) => startOf(h, who, false) !== null);
  const weekend = together(who) ? draw(who, weekendKey(who), mine.filter((h) => !h.who.ages), false) : draw(who, who.id, mine, true);
  const a = draw(who, who.id + 0x100000, week.filter((h) => h.key !== weekend), true);
  const b = draw(who, who.id + 0x200000, week.filter((h) => h.key !== weekend && h.key !== a), true);
  return { weekend, weekdays: [a, b] };
}
const weekendDay = (who, key) => key === "mass" || roll(Math.min(who.id, who.spouse ?? who.id), 0, 54) < 0.5 ? 6 : 5; // 5 Saturday, 6 Sunday

export const hobbyOn = (who, day) => keep(of(who).hobbies, day, () => planned(who, day));
function planned(who, day) {
  const { weekend, weekdays } = likesOf(who), wd = mod(day, 7);
  let key = null;
  if (wd >= 5) key = wd === weekendDay(who, weekend) ? weekend : null;
  else if (wd !== 2) key = weekdays[(wd % 3 + (roll(who.id, 0, 56) < 0.5)) % 2]; // Monday and Thursday one, Tuesday and Friday the other
  if (!key) return null;
  const start = startOf(byKey.get(key), who, wd >= 5);
  if (start === null) return null;
  const from = day * DAY + start * MIN;
  return { key, from, to: from + HOUR };
}

export function cheer(who, ms, { did = hobbyOn } = {}) {
  for (let day = Math.floor(ms / DAY), i = 0; i < 2; i++, day--) {
    const h = did(who, day);
    if (h && ms >= h.to && ms - h.to < CHEER_MS) return { key: h.key, since: h.to };
  }
  return null;
}

// Meals. The times are each person's own, the same every day. shortcut: night shifts eat and sleep like everybody else (most
// shops are shut when they would eat); give them their own day when somebody is seen doing it.
const minute = (who, salt, from, span) => from + Math.floor(roll(who.id, 0, salt) * span);
const times = (who) => of(who).times ??= [minute(who, 60, 6 * 60, 150), minute(who, 62, 12 * 60, 90), minute(who, 64, 18 * 60 + 30, 75)];
const LUNCH_OUT = [0.4, 0.5, 0.6, 0.7, 0.75, 0.8];
const SHOPS = {
  breakfast: [["panaderia", "desayuno"]],
  lunch: [["corrientazo", "almuerzo"], ["corrientazo", "almuerzo"], ["corrientazo", "sopa"], ["tienda", "empanada"]],
  supper: [["stall", "arepas"], ["stall", "hot-dogs"], ["stall", "empanadas"], ["panaderia", "pan"]],
};

export const mealsOf = (who, day) => keep(of(who).meals, day, () => cooked(who, day));
function cooked(who, day) {
  const [b, l, s] = times(who), kind = who.job?.kind ?? "work", weekend = mod(day, 7) >= 5, date = mod(day, 30);
  const working = !weekend && (kind === "work" || kind === "study"), stratum = who.lives?.stratum ?? 1;
  const purse = date >= 23 ? 0.5 : date < 7 ? 1.1 : 1; // short of money at the end of the month
  const meal = (name, at, chance, salt) => {
    const shops = SHOPS[name], out = roll(who.id, day, salt) < chance * purse;
    const [place, thing] = out ? shops[Math.floor(roll(who.id, day, salt + 2) * shops.length)] : ["home", null];
    return { meal: name, at: day * DAY + at * MIN, place, thing, price: out ? priceOf(place, thing, who.lives?.name?.es) : 0 };
  };
  return {
    breakfast: meal("breakfast", b, working ? 0.15 : 0.08, 70),
    lunch: meal("lunch", l, working ? (kind === "study" ? 0.45 : LUNCH_OUT[stratum - 1] ?? 0.4) : weekend ? 0.25 : 0.1, 74),
    supper: meal("supper", s, weekend ? 0.2 : 0.1, 78),
  };
}

// Time awake between two moments: from wake to BED of each day.
function awake(from, to, wake) {
  let sum = 0;
  for (let d = Math.floor(from / DAY); d * DAY < to; d++) sum += Math.max(0, Math.min(to, d * DAY + BED) - Math.max(from, d * DAY + wake));
  return sum;
}
const hungerSince = (from, to, wake) => Math.min(1, awake(from, to, wake) / HUNGRY_MS);
const share = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from))); // of the most that hunger can take

const eaten = (m, missed) => m.place === "home" || !(typeof missed === "function" ? missed(m) : missed);
const LATEST = ["supper", "lunch", "breakfast"];
function lastMeal(who, ms, missed) {
  for (let day = Math.floor(ms / DAY), i = 0; i < 3; i++, day--) {
    const meals = mealsOf(who, day);
    for (const name of LATEST) {
      const m = meals[name];
      if (m.at <= ms && eaten(m, missed)) return m;
    }
  }
  return null;
}
// Time awake since they last ate.
function fasted(who, ms, missed) {
  const last = lastMeal(who, ms, missed);
  return last ? awake(last.at, ms, (times(who)[0] - 30) * MIN) : Infinity;
}
export const hunger = (who, ms, { missed } = {}) => Math.min(1, fasted(who, ms, missed) / HUNGRY_MS);

// Been to the gym in the last four days (Monday and Thursday, or Tuesday and Friday: never longer apart).
function trains(who, ms, did) {
  if (!likesOf(who).weekdays.includes("gym")) return false; // once a week, at the weekend, makes nobody strong
  for (let day = Math.floor(ms / DAY), i = 0; i < 5; i++, day--) {
    const h = did(who, day);
    if (h?.key === "gym" && mod(day, 7) < 5 && h.to <= ms && ms - h.to < 4 * DAY) return true;
  }
  return false;
}
const two = (n) => Math.round(n * 100) / 100;
export function strength(who, ms, { missed, did = hobbyOn } = {}) {
  const gym = trains(who, ms, did) ? 1.25 + Math.floor(roll(who.id, 0, 66) * 16) / 100 : 1;
  return two(Math.max(0.6, Math.min(1.4, gym * (who.age > 55 ? 0.9 : 1) - 0.35 * share(fasted(who, ms, missed), WEAK_FROM, WEAK_TO))));
}

// {o|a}: masculine | feminine, as in identity.
const gender = (s, who) => s.replace(/\{([^{}|]*)\|([^{}]*)\}/g, (_, m, f) => who.sex === "f" ? f : m);
// culto: the church they go to is the Pentecostal one (routines.mjs), where there is no mass.
export function sayLikes(who, culto = false) {
  const { weekend, weekdays } = likesOf(who), [a, b, w] = [...weekdays, weekend].map((k) => byKey.get(k)), sunday = weekendDay(who, weekend) === 6;
  const es = gender(`Le gusta ${a.es} y ${b.es} entre semana, y ${w.es} los ${sunday ? "domingos" : "sábados"}`, who).replace(/ y (?=h?i(?![ae]))/g, " e "); // "e ir"
  const en = `Likes ${a.en} and ${b.en} on weekdays, and ${w.en} on ${sunday ? "Sundays" : "Saturdays"}`;
  return culto ? { es: es.replace("ir a misa", "ir al culto"), en: en.replace("going to mass", "going to the service") } : { es, en };
}
const NOT_YET = { breakfast: ["no ha desayunado", "no breakfast yet"], lunch: ["no ha almorzado", "no lunch yet"], supper: ["no ha cenado", "no supper yet"] };
export function sayHunger(who, ms, opts) {
  if (hunger(who, ms, opts) <= KINO_WEAK_FROM) return null;
  // Only a meal of today that was due and that they went without is named.
  const meals = mealsOf(who, Math.floor(ms / DAY)), due = LATEST.find((name) => meals[name].at <= ms);
  if (!due || eaten(meals[due], opts?.missed)) return { es: "Tiene hambre", en: "Hungry" };
  const [es, en] = NOT_YET[due];
  return { es: `Tiene hambre: ${es}`, en: `Hungry: ${en}` };
}
export function sayCheer(who, ms, opts) {
  const c = cheer(who, ms, opts);
  if (!c) return null;
  const { done } = byKey.get(c.key);
  return { es: gender(done.es, who), en: done.en };
}

// createBody({ storage, now }), Kino's own: hunger 0 to 1, strength 0.7 to 1.3 (food, and the days of gym of the last three),
// eat(thing of PRICES) -> whether it is food, train(), read() (at the library), rest() (at the church) and rested (today), cheer, load(), save(leaving) as money.mjs.
const MEALS = new Set(["almuerzo", "desayuno"]);
const BITES = new Set(["gaseosa", "empanada", "pan", "tinto", "sopa", "fruta", "jugo", "torta", "crispetas", "hot-dogs", "ice-cream", "arepas", "wafers", "fruit", "coffee", "empanadas", "sweets"]);
const SAVE_MS = 10000, KEY = "ciudad.body", WAKE = 6 * HOUR;

export function createBody({ storage, now }) {
  // h: the hunger at the moment `at`. gym: the last days trained. trained, studied: when, for the cheer.
  let h = 0, at = now(), gym = [], trained = null, studied = null, rested = null;
  let dirty = false, ate = false, unread = true, loading = false, savedAt = -Infinity;
  const hungerNow = () => Math.min(1, h + hungerSince(at, now(), WAKE));
  const today = () => Math.floor(now() / DAY);
  const latest = (a, b) => a === null || b > a ? b : a;

  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const text = await storage.get(KEY);
      unread = false;
      let s = null;
      try { s = JSON.parse(text); } catch { /* starts over */ }
      if (s?.v === 1 && s.h >= 0 && s.h <= 1 && typeof s.h === "number" && Number.isFinite(s.at)) {
        // what is later than now is from before the clock was set back
        if (!ate) { h = s.h; at = Math.min(s.at, now()); } // eaten before this was read: that stands
        gym = [...new Set([...(Array.isArray(s.gym) ? s.gym.filter((d) => Number.isInteger(d) && d <= today()) : []), ...gym])].slice(-3);
        if (Number.isFinite(s.trained) && s.trained <= now()) trained = latest(trained, s.trained);
        if (Number.isFinite(s.studied) && s.studied <= now()) studied = latest(studied, s.studied);
        if (Number.isFinite(s.rested) && s.rested <= now()) rested = latest(rested, s.rested);
      } else { if (!ate) at = now(); dirty = true; } // a new game: from now, and kept
    } catch { /* not read: tried again at the next save */ }
    loading = false;
  }

  async function write() {
    if (unread) await load();
    if (unread || !dirty) return;
    dirty = false;
    try { await storage.set(KEY, JSON.stringify({ v: 1, h, at, gym, trained, studied, rested })); } catch { dirty = true; }
  }

  return {
    get hunger() { return hungerNow(); },
    get strength() {
      const days = gym.filter((d) => d <= today() && today() - d < 3).length;
      return two(Math.max(0.7, Math.min(1.3, 1 + 0.1 * days - 0.3 * share(hungerNow(), KINO_WEAK_FROM, 1))));
    },
    get cheer() {
      const gymLast = trained !== null && (studied === null || trained >= studied), since = gymLast ? trained : studied;
      return since !== null && now() >= since && now() - since < CHEER_MS ? { key: gymLast ? "gym" : "library", since } : null;
    },
    eat(thing) {
      const fills = MEALS.has(thing) ? 1 : BITES.has(thing) ? 1 / 3 : 0;
      if (!fills) return false;
      h = Math.max(0, hungerNow() - fills); at = now();
      dirty = ate = true;
      return true;
    },
    train() {
      if (!gym.includes(today())) gym = [...gym, today()].slice(-3);
      trained = now(); dirty = true;
    },
    read() { studied = now(); dirty = true; },
    rest() { rested = now(); dirty = true; },
    get rested() { return rested !== null && Math.floor(rested / DAY) === today(); },
    load,
    /** Writes at most every 10 s, `leaving` writes now; a promise only when it writes. */
    save(leaving = false) {
      if ((!dirty && !unread) || loading || (!leaving && Math.abs(now() - savedAt) < SAVE_MS)) return;
      savedAt = now();
      return write();
    },
  };
}
