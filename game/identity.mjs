// Who each person is (no DOM, no GL). Everything follows from their id, their look and their home, worked out when somebody
// asks: the same id is always the same person, and nothing is stored.
import { PER_SECTOR, hash, personId, random, sectorOf } from "./citizens.mjs";
import { limitOf } from "./fight.mjs";
import { LOOKS } from "./looks.mjs";
import { ANIMALS, COATS, COLOURS, CREW, FAMOUS, FIRST, FOODS, HAS, JOBS, KIN, LAST, LIKES, PACES, PETS, POLICE, REASONS, RELATIVES, SEEKING, SOUGHT, STORIES, TRAITS, WISHES, WORDS, WORRIES } from "./identity-data.mjs";

const WORKING = [20, 62]; // the ages at which people look for a job
const GAP = 12; // years between two who are married
const MARRY = 22, PARENT = 20, LAST_CHILD = 42; // the youngest to be married and to have a child, and a mother's oldest
const SAME_SEX = 5; // % of the pairs of one sex who may be a couple
const NERVE = { 100: "shy", 30: "brave", 0: "stubborn" }; // by the energy at which they give up a fight
// Everything has dice of its own, so that nothing changes because something else did. citizens.mjs and fight.mjs have 0-15, couple() 16 and 17.
const AGE = 18, NAME = 19, PAST = 20, YEARS = 21, KIDS = 22, GRANDKIDS = 23, PET = 24, SHIFT = 25, FORM = 26, COLOUR = 27, TALK = 28, RELATIVE = 29, HALF = 31, LINE = 32, SEEK = 33;

const dice = (seed, id, salt) => { const p = { rng: hash(seed, id, salt) || 1 }; return (n) => random(p) % n; };
const within = (n, [from, to]) => n >= from && n <= to;
const agesOf = ({ look }) => LOOKS[look].hair === "grey" ? [60, 82] : LOOKS[look].head === "cap" ? [18, 45] : [18, 59];

/** May these two, { id, look }, be married to each other? The same whoever comes first. The marriages were settled with it: changing
 *  it, or the ages of a look, may leave some couple too far apart. */
export function couple(a, b, seed = 1) {
  const [a0, a1] = agesOf(a), [b0, b1] = agesOf(b);
  if (a0 - b1 > GAP || b0 - a1 > GAP) return false;
  return LOOKS[a.look].sex !== LOOKS[b.look].sex || hash(hash(seed, Math.min(a.id, b.id), 16), Math.max(a.id, b.id), 17) % 100 < SAME_SEX;
}

/** The people of the same sector, whom they know by name. */
export function neighbours(id) {
  const { sx, sy } = sectorOf(id);
  return Array.from({ length: PER_SECTOR }, (_, slot) => personId(sx, sy, slot)).filter((n) => n !== id);
}

// A first name of their generation that nobody in the family has.
function firstName(sex, age, roll, used) {
  const names = FIRST[sex].find(([oldest]) => age <= oldest)[1];
  let name;
  do name = names[roll(names.length)]; while (used.has(name));
  used.add(name);
  return name;
}

function adult({ id, look }, age, seed, used) {
  const roll = dice(seed, id, NAME), { sex } = LOOKS[look], first = firstName(sex, age, roll, used);
  let father, mother;
  do father = LAST[roll(LAST.length)]; while (FAMOUS.has(`${first} ${father}`));
  do mother = LAST[roll(LAST.length)]; while (mother === father);
  return { id, sex, age, first, last: `${father} ${mother}` };
}

// What the two of a home share, drawn from the lower id so that both tell the same: their ages, the years together, children, pet.
function household(me, mate, zone, seed) {
  const [a, b] = mate && mate.id < me.id ? [mate, me] : [me, mate], own = (what) => dice(seed, a.id, what), used = new Set();
  const between = (from, to, roll) => from + roll(to - from + 1);
  const [a0, a1] = agesOf(a), adults = [];
  let roll = own(AGE);
  if (b) {
    const [b0, b1] = agesOf(b), age = between(Math.max(a0, b0 - GAP, MARRY), Math.min(a1, b1 + GAP), roll);
    adults.push(adult(a, age, seed, used), adult(b, Math.min(b1, Math.max(b0, MARRY, age + roll(GAP + 1) + roll(GAP + 1) - GAP)), seed, used));
  } else adults.push(adult(a, between(a0, a1, roll), seed, used));

  const { age } = adults[0], luck = own(PAST)(100);
  const past = b ? null : age >= 62 && luck < 45 ? "widowed" : age >= 32 && luck < (age >= 62 ? 65 : 30) ? "separated" : null;
  const born = (years) => { const sex = roll(2) ? "f" : "m"; return { sex, age: years, first: firstName(sex, years, roll, used) }; };
  const ages = adults.map((p) => p.age), women = adults.filter((p) => p.sex === "f").map((p) => p.age);
  const eldest = Math.min(...ages) - PARENT, last = Math.max(b ? 1 : 5, Math.max(...(women.length ? women : ages)) - LAST_CHILD); // the small ones of the separated come at weekends
  const kids = [], grandkids = [];
  roll = own(KIDS);
  if ((b || past) && eldest >= last && roll(100) < 75) {
    for (let years = between(last, eldest, roll); years >= last; years -= 2 + roll(4)) {
      kids.push(born(years));
      if (roll(100) >= [60, 25, 0][kids.length - 1]) break;
    }
  }
  roll = own(GRANDKIDS);
  for (const kid of kids.slice(0, 2)) if (kid.age > 22 && roll(100) < 60) grandkids.push(born(between(Math.max(1, kid.age - 40), Math.min(22, kid.age - 21), roll)));
  return { adults, past, kids, grandkids, used, years: b ? between(Math.max(1, kids[0]?.age ?? 1), eldest, own(YEARS)) : 0, pet: petOf(zone, own(PET)) };
}

// Four homes in ten have one. Cats belong to the neighbourhoods of houses; among the flats they are few.
function petOf(zone, roll) {
  if (roll(100) >= 40) return null;
  const kind = roll(100) < (HAS.cats.includes(zone.key) ? 50 : 12) ? "cat" : "dog", sex = roll(2) ? "f" : "m";
  const coat = COATS[kind][roll(COATS[kind].length)], names = [...PETS[kind][sex], ...coat[sex]];
  return { kind, sex, coat, first: names[roll(names.length)] };
}

// The conditions of identity-data.mjs. c: the person so far.
const somebody = (c, name, ages) => c.people[name]?.find((p) => !Array.isArray(ages) || within(p.age, ages));
const relative = (name) => (ages, c) => !!somebody(c, name, ages);
const FITS = {
  age: (v, c) => within(c.age, v), s: (v, c) => within(c.zone.stratum, v), sex: (v, c) => v === c.sex,
  zone: (v, c) => v.includes(c.zone.key), at: (v, c) => v.includes(c.at.key), visitor: (v, c) => v === c.visitor, dwelling: (v, c) => v === c.dwelling,
  outskirts: (v, c) => v === !!c.zone.outskirts, inCity: (v, c) => v === !c.at.outskirts, near: (_, c) => c.job.where !== "home" && (!HAS[c.place] || HAS[c.place].includes(c.at.key)),
  job: (v, c) => v.some((k) => c.tags.includes(k)), nojob: (v, c) => !v.some((k) => c.tags.includes(k)),
  hours: (v, c) => v.includes(c.hours), nerve: (v, c) => v.includes(c.nerve), form: (v, c) => v === c.form, unlike: (v, c) => !c.traits.some((t) => v.includes(t.en)),
  married: (v, c) => v === c.married, past: (v, c) => v.includes(c.past), pet: (v, c) => v === c.people.pet?.[0].kind, kin: (v, c) => !!c.people[v],
  child: relative("child"), childAway: relative("childAway"), grandchild: relative("grandchild"), animal: (v, c) => v === c.animal?.key, food: (v, c) => v === c.food?.key,
};
// A line about them in particular comes up more often than one anybody could say.
const CLOSE = { job: 15, animal: 12, food: 12, child: 8, childAway: 8, grandchild: 8, kin: 8, past: 8, pet: 6, zone: 2, married: 3 };

// What pick() needs of a line, worked out once: its conditions, weight and topics, and the number its luck comes from.
const made = new WeakMap();
function make(line) {
  const own = Object.keys(line), it = {
    fits: own.filter((k) => FITS[k]).map((k) => [FITS[k], line[k]]), weight: line.w ?? Math.max(1, ...own.map((k) => CLOSE[k] ?? 1)), topics: [line.topic ?? []].flat(),
    mark: [...line.key ?? line.es].reduce((n, ch) => Math.imul(n ^ ch.codePointAt(0), 0x01000193), 0x811c9dc5),
  };
  made.set(line, it);
  return it;
}

// Every line that fits draws for itself and the luckiest wins (by weight): a new line only takes those it wins from the others.
// told: a line only one of the two in a home says, so that they do not tell the same. That, and not repeating a topic, give way only
// when no other line is left.
function pick(list, c, told = false) {
  let best = null, least = Infinity;
  for (const line of list) {
    const { fits, weight, topics, mark } = made.get(line) ?? make(line);
    if (!fits.every(([fit, v]) => fit(v, c))) continue;
    const again = topics.some((t) => c.topics.has(t)), theirs = told && c.married && (hash(c.home, mark, HALF) & 1) !== c.half;
    const luck = -Math.log((hash(c.own, mark, LINE) + 0.5) / 2 ** 32) / weight + again * 1e3 + theirs * 1e6;
    if (luck < least) { least = luck; best = line; }
  }
  for (const topic of made.get(best).topics) c.topics.add(topic);
  return best;
}

// {o|a}, {child}, {child:hijo|hija}: see identity-data.mjs.
function text(line, c) {
  const one = (name) => somebody(c, name, line[name]);
  const fill = (s) => s.replace(/\{(?:(\w+):)?([^{}|]*)(?:\|([^{}]*))?\}/g, (_, whose = "self", m, f) => f === undefined ? one(m).first : one(whose).sex === "f" ? f : m);
  return { es: fill(line.es).replace(/ y (?=H?[IÍ])/g, " e "), en: fill(line.en) }; // Ana e Iván
}

const NUMBERS = { es: ["", "un", "dos", "tres"], en: ["", "a", "two", "three"] };
// "dos hijos", "a daughter": [one, several] of men, of women and, in English, of both.
function count(people, es, en) {
  const n = people.length, women = people.filter((p) => p.sex === "f").length, kind = women === n ? 1 : women ? 2 : 0;
  return { es: `${n === 1 && kind ? "una" : NUMBERS.es[n]} ${es[kind % 2]}${n > 1 ? "s" : ""}`, en: `${NUMBERS.en[n]} ${kind === 2 ? en[2] : en[kind] + (n > 1 ? "s" : "")}` };
}
const named = (people, and) => people.map((p) => `${p.first} (${p.age})`).join(", ").replace(/, ([^,]*)$/, ` ${and} $1`);

// Their family in short phrases, from their side: whoever is not married lives alone, so all of theirs live elsewhere.
function familyOf(c, home) {
  const lines = [], { child, childAway } = c.people, years = home.years;
  const group = (people, es, en, thenEs, thenEn) => {
    if (!people?.length) return;
    const n = count(people, es, en), i = people.length > 1 ? 1 : 0;
    lines.push({ es: `${n.es}${thenEs[i]}: ${named(people, "y")}`, en: `${n.en}${thenEn[i]}: ${named(people, "and")}` });
  };
  const CHILD = [["hijo", "hija"], ["son", "daughter", "children"]];
  if (c.married) lines.push({ es: `su {spouse:esposo|esposa} {spouse}, con quien lleva ${years === 1 ? "un año" : `${years} años`} de casad{o|a}`, en: `{his|her} {spouse:husband|wife} {spouse}, married for ${years === 1 ? "a year" : `${years} years`}` });
  if (c.past) lines.push(c.past === "widowed" ? { es: "viud{o|a}", en: "widowed" } : { es: "separad{o|a}", en: "separated" });
  if (c.married) group(child, ...CHILD, [" en la casa", " en la casa"], [" at home", " at home"]);
  else group(child, ...CHILD, [" que l{o|a} visita los fines de semana", " que l{o|a} visitan los fines de semana"], [" who visits at weekends", " who visit at weekends"]);
  group(childAway, ...CHILD, [" que ya vive aparte", " que ya viven aparte"], [" who has left home", " who have left home"]);
  group(c.people.grandchild, ["nieto", "nieta"], ["grandson", "granddaughter", "grandchildren"], ["", ""], ["", ""]);
  for (let n = (c.married ? 1 : 2) - (home.kids.length ? 1 : 0); n > 0; n--) {
    const line = pick(RELATIVES, c, true);
    for (const who of line.brings ?? []) {
      const [sex, older] = KIN[who];
      c.people[who] = [{ sex, first: firstName(sex, Math.max(18, c.age + older), dice(c.own, sex.charCodeAt(0) + older, RELATIVE), home.used) }];
    }
    lines.push(line);
  }
  const said = lines.map((line) => text(line, c));
  return { es: said.map((l) => l.es).join("; "), en: said.map((l) => l.en).join("; ") };
}

/**
 * id, look: the person, as citizens.mjs has them. home: the zone of places.mjs where they live. seen: the one where they are seen, always
 * the same (their sector's, not where they happen to be walking). house: homeOf(id), or null; its `visitor` says that seen is not home.
 * address: address(house). mate: { id, look } of whom they are married to, or null. officer: they are police, true or the key of their beat (which says where they report); nothing else about who they
 * are changes, only what they do and talk about. Whoever looks for a job has job.kind "seeking" and job.trade, what they know how to do.
 * crew: places.crewOf(id), who works in an ambulance, or null: again only what they do and talk about changes.
 */
export function whoIs({ id, look, home, seen = home, house = null, address = null, mate = null, officer = false, crew = null, seed = 1 }) {
  const shared = household({ id, look }, mate, home, seed), { pet, kids } = shared;
  const self = shared.adults.find((p) => p.id === id), spouse = shared.adults.find((p) => p !== self), { sex, age, first, last } = self;
  const people = { self: [self], spouse: spouse && [spouse], pet: pet && [pet], grandchild: shared.grandkids, child: kids.filter((k) => k.age < 18), childAway: kids.filter((k) => k.age >= 18) };
  const c = {
    own: hash(seed, id, LINE), home: hash(seed, Math.min(id, mate?.id ?? id), HALF), half: +(mate?.id < id), sex, age, zone: home, at: seen, visitor: !!house?.visitor, dwelling: house && (house.unit ? "flat" : house.kind),
    nerve: NERVE[limitOf(id, seed)], married: !!mate, past: shared.past, people, topics: new Set(), tags: [], traits: [],
  };
  const say = (line) => text(line, c);

  // Who they are: none of this depends on what they say.
  const employ = (job, place) => {
    c.job = job; c.place = place; c.hours = job.shifts[dice(seed, id, SHIFT)(job.shifts.length)];
    c.kind = ["study", "retired", "home", "seeking"].find((k) => job.tags.includes(k)) ?? "work";
    c.tags = [...job.tags, c.kind];
  };
  const trade = pick(JOBS, c), form = dice(seed, id, FORM), shade = dice(seed, id, COLOUR);
  employ(trade, trade.place);
  // Bogotá says "usted" even between friends; "tú" comes with youth and with money.
  c.form = form(100) < (age >= 60 ? 10 : home.stratum > 3 ? 75 : age < 35 ? 35 : 20) ? "tu" : "usted";
  c.traits.push(pick(TRAITS, c));
  c.traits.push(pick(TRAITS, c));
  const { top, cap = top } = LOOKS[look], shades = shade(100) < 58 ? [top, cap] : Object.keys(COLOURS), colour = COLOURS[shades[shade(shades.length)]];
  c.animal = pet ? ANIMALS.find((a) => a.key === pet.kind) : pick(ANIMALS, c);
  c.food = pick(FOODS, c);

  // Of a married couple only one, the same whoever is asked, may be without a job; so that one is twice as likely to be.
  const sought = SOUGHT[trade.key] === undefined ? trade : SOUGHT[trade.key];
  const could = c.kind === "work" && within(age, WORKING) && sought && !["own", "street"].some((t) => trade.tags.includes(t)) && (!c.married || (c.home & 1) === c.half);
  if (could && !officer && !crew && dice(seed, id, SEEK)(1000) < SEEKING[home.key] * (c.married ? 2 : 1)) {
    const title = say(sought);
    c.trade = { key: trade.key, title, place: trade.place };
    employ({ key: "seeking", es: `busca trabajo de ${title.es}`, en: `looking for work as ${/^[aeiou](?!ni)/i.test(title.en) ? "an" : "a"} ${title.en}`, where: "home", shifts: ["none"], tags: ["seeking"] }, null);
  }
  if (officer) employ(POLICE, HAS["police-post"].includes(typeof officer === "string" ? officer : seen.key) ? "police-post" : "police");

  if (crew) employ(CREW[crew[0]], "hospital");

  // What they say.
  const family = familyOf(c, shared), reason = c.visitor ? pick(REASONS, c) : null;
  const [story, likes, worry, wish] = [STORIES, LIKES, WORRIES, WISHES].map((list) => pick(list, c, true));
  const words = [];
  for (let n = 2 + dice(seed, id, TALK)(2); n > 0; n--) words.push(pick(WORDS.filter((w) => !words.includes(w)), c));
  return {
    id, first, last, sex, age, look, visitor: c.visitor, reason: reason && say(reason),
    lives: { key: home.key, name: home.name, stratum: home.stratum, home: house?.index ?? null, with: mate ? [mate.id] : [], address },
    civil: mate ? "married" : "single", spouse: mate?.id ?? null, family, pet: pet && { kind: pet.kind, name: pet.first, sex: pet.sex, coat: { key: pet.coat.key, ...say(pet.coat) } },
    job: { key: c.job.key, title: say(c.job), kind: c.kind, at: c.job.where, place: c.place, hours: c.hours, ...(c.trade && { trade: c.trade }) },
    traits: c.traits.map(say), nerve: c.nerve, likes: say(likes), worry: say(worry), wish: say(wish), story: say(story),
    speech: { form: c.form, words: words.map(say), pace: say(pick(PACES, c)) },
    favourites: { colour, animal: say(c.animal), food: say(c.food) },
  };
}
