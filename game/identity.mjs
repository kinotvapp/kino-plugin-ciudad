// Who each person is (no DOM, no GL). Everything follows from their id, their look and their home, worked out when somebody
// asks: the same id is always the same person, and nothing is stored.
import { hash, random } from "./citizens.mjs";
import { limitOf } from "./fight.mjs";
import { LOOKS } from "./looks.mjs";
import { ANIMALS, COLOURS, FAMOUS, FIRST, FOODS, HAS, JOBS, KIN, KINDS, LAST, LIKES, PACES, PETS, REASONS, RELATIVES, STORIES, TRAITS, WISHES, WORDS, WORRIES, ZONES } from "./identity-data.mjs";

// To be replaced by: import { PER_SECTOR, personId, sectorOf } from "./citizens.mjs";
export const PER_SECTOR = 2, personId = (sx, sy, slot) => (sy * 64 + sx) * 4 + slot, sectorOf = (id) => ({ sx: Math.floor(id / 4) % 64, sy: Math.floor(id / 256), slot: id % 4 });

const GAP = 12; // years between two who are married
const MARRY = 22, PARENT = 20, LAST_CHILD = 42; // the youngest to be married and to have a child, and a mother's oldest
const SAME_SEX = 5; // % of the pairs of one sex who are a couple: about 6 % of the couples there are
const NERVE = { 100: "shy", 30: "brave", 0: "stubborn" }; // by the energy at which they give up a fight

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

function firstName(sex, age, roll) {
  const names = FIRST[sex].find(([oldest]) => age <= oldest)[1];
  return names[roll(names.length)];
}

function adult({ id, look }, age, seed) {
  const roll = dice(seed, id, 19), { sex } = LOOKS[look], first = firstName(sex, age, roll);
  let father, mother;
  do father = LAST[roll(LAST.length)]; while (FAMOUS.has(`${first} ${father}`));
  do mother = LAST[roll(LAST.length)]; while (mother === father);
  return { id, sex, age, first, last: `${father} ${mother}` };
}

// What the two of a home share, drawn from the lower id so that both tell the same: their ages, the years together, children, pet.
function household(me, mate, seed) {
  const [a, b] = mate && mate.id < me.id ? [mate, me] : [me, mate], roll = dice(seed, a.id, 18);
  const between = (from, to) => from + roll(to - from + 1);
  const [a0, a1] = agesOf(a), adults = [];
  if (b) {
    const [b0, b1] = agesOf(b), age = between(Math.max(a0, b0 - GAP, MARRY), Math.min(a1, b1 + GAP));
    adults.push(adult(a, age, seed), adult(b, Math.min(b1, Math.max(b0, MARRY, age + roll(GAP + 1) + roll(GAP + 1) - GAP)), seed));
  } else adults.push(adult(a, between(a0, a1), seed));

  const { age } = adults[0], luck = roll(100);
  const past = b ? null : age >= 62 && luck < 45 ? "widowed" : age >= 32 && luck < (age >= 62 ? 65 : 30) ? "separated" : null;
  const used = new Set(adults.map((p) => p.first));
  const born = (years) => {
    const sex = roll(2) ? "f" : "m";
    let first;
    do first = firstName(sex, years, roll); while (used.has(first));
    used.add(first);
    return { sex, age: years, first };
  };
  const youngest = Math.min(...adults.map((p) => p.age)), mother = Math.max(...(adults.some((p) => p.sex === "f") ? adults.filter((p) => p.sex === "f") : adults).map((p) => p.age));
  const kids = [], grandkids = [], eldest = youngest - PARENT, last = Math.max(b ? 1 : 5, mother - LAST_CHILD); // the small ones of the separated come at weekends
  if ((b || past) && eldest >= last && roll(100) < 75) {
    for (let years = between(last, eldest); years >= last; years -= 2 + roll(4)) {
      kids.push(born(years));
      if (roll(100) >= [60, 25, 0][kids.length - 1]) break;
    }
  }
  for (const kid of kids.slice(0, 2)) if (kid.age > 22 && roll(100) < 60) grandkids.push(born(between(Math.max(1, kid.age - 40), Math.min(22, kid.age - 21))));
  const pet = roll(100) < 35 ? PETS[roll(PETS.length)] : null;
  return {
    adults, past, kids, grandkids, years: b ? between(Math.max(1, kids[0]?.age ?? 1), youngest - PARENT) : 0,
    pet: pet && { ...pet, first: pet.names[roll(pet.names.length)] },
  };
}

// The conditions of identity-data.mjs. c: the person so far.
const somebody = (c, name, ages) => c.people[name]?.find((p) => !Array.isArray(ages) || within(p.age, ages));
const relative = (name) => (ages, c) => !!somebody(c, name, ages);
const FITS = {
  age: (v, c) => within(c.age, v), s: (v, c) => within(c.zone.stratum, v), sex: (v, c) => v === c.sex,
  zone: (v, c) => v.includes(c.zone.key), at: (v, c) => v.includes(c.at.key), visitor: (v, c) => v === c.visitor,
  outskirts: (v, c) => v === !!c.zone.outskirts, inCity: (v, c) => v === !c.at.outskirts, place: (v, c) => !v || c.kinds.includes(v),
  near: (_, c) => !HAS[c.place] || HAS[c.place].includes(c.at.key),
  job: (v, c) => v.some((k) => c.tags.includes(k)), nojob: (v, c) => !v.some((k) => c.tags.includes(k)),
  hours: (v, c) => v.includes(c.hours), nerve: (v, c) => v.includes(c.nerve), form: (v, c) => v === c.form,
  married: (v, c) => v === c.married, past: (v, c) => v.includes(c.past), pet: (v, c) => v === c.people.pet?.[0].kind, kin: (v, c) => !!c.people[v],
  child: relative("child"), childAway: relative("childAway"), grandchild: relative("grandchild"),
};
// A line about them in particular comes up more often than one anybody could say.
const CLOSE = { job: 15, child: 8, childAway: 8, grandchild: 8, kin: 8, past: 8, pet: 6, zone: 4, married: 3 };
const weight = (line) => line.w ?? Math.max(1, ...Object.keys(CLOSE).map((k) => k in line ? CLOSE[k] : 1));
const animalOf = (line) => line.animal ?? line.pet;
const topicsOf = (line) => [line.topic, animalOf(line) && "animal", line.food && "food"].flat().filter(Boolean);

function pick(list, c, roll) {
  const open = list.filter((line) => Object.keys(line).every((k) => !FITS[k] || FITS[k](line[k], c)) && !topicsOf(line).some((t) => c.topics.has(t)));
  let n = roll(open.reduce((sum, line) => sum + weight(line), 0));
  const line = open.find((o) => (n -= weight(o)) < 0);
  for (const topic of topicsOf(line)) c.topics.add(topic);
  return line;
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
function familyOf(c, home, roll) {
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
    const line = pick(RELATIVES, c, roll);
    for (const who of line.brings ?? []) {
      const [sex, older] = KIN[who];
      c.people[who] = [{ sex, first: firstName(sex, Math.max(18, c.age + older), roll) }];
    }
    lines.push(line);
  }
  if (home.pet) lines.push({ es: `${home.pet.es}: {pet}`, en: `${home.pet.en}: {pet}` });
  const said = lines.map((line) => text(line, c));
  return { es: said.map((l) => l.es).join("; "), en: said.map((l) => l.en).join("; ") };
}

/**
 * id, look: the person, as citizens.mjs has them. home: the zone of places.mjs where they are seen, always the same one (not where
 * they happen to be walking). house: homeOf(id), whose `zone` is where they live and `visitor` says that it is another one;
 * address: address(house). mate: { id: homeOf(id).spouse, look: theirs }, or null for whoever is single. kinds: the places' kinds.
 */
export function whoIs({ id, look, home, house = null, address = null, mate = null, kinds = KINDS, seed = 1 }) {
  const shared = household({ id, look }, mate, seed), roll = dice(seed, id, 20);
  const self = shared.adults.find((p) => p.id === id), spouse = shared.adults.find((p) => p !== self), { sex, age, first, last } = self;
  const zone = ZONES.find((z) => z.key === house?.zone) ?? home, nerve = NERVE[limitOf(id, seed)];
  const people = {
    self: [self], spouse: spouse && [spouse], pet: shared.pet && [shared.pet], grandchild: shared.grandkids,
    child: shared.kids.filter((k) => k.age < 18), childAway: shared.kids.filter((k) => k.age >= 18),
  };
  const c = { sex, age, zone, at: home, visitor: !!house?.visitor, kinds, nerve, married: !!mate, past: shared.past, people, topics: new Set(), tags: [] };

  const family = familyOf(c, shared, roll), job = pick(JOBS, c, roll);
  c.tags = ["study", "retired", "home"].some((k) => job.tags.includes(k)) ? job.tags : [...job.tags, "work"];
  c.hours = job.shifts[roll(job.shifts.length)];
  c.place = job.place;
  // Bogotá says "usted" even between friends; "tú" comes with youth and with money.
  c.form = roll(100) < (age >= 60 ? 10 : zone.stratum > 3 ? 75 : age < 35 ? 35 : 20) ? "tu" : "usted";
  const reason = c.visitor ? pick(REASONS, c, roll) : null;
  const traits = [pick(TRAITS, c, roll), pick(TRAITS, c, roll)];
  const [story, likes, worry, wish] = [STORIES, LIKES, WORRIES, WISHES].map((list) => pick(list, c, roll));
  const words = [];
  for (let n = 2 + roll(2); n > 0; n--) words.push(pick(WORDS.filter((w) => !words.includes(w)), c, roll));
  const pace = pick(PACES, c, roll);

  const { top, cap = top } = LOOKS[look], shades = roll(100) < 58 ? [top, cap] : Object.keys(COLOURS);
  const animal = [story, likes].map(animalOf).find(Boolean) ?? shared.pet?.kind, food = [story, likes].find((l) => l.food)?.food;
  const say = (line) => text(line, c);
  return {
    id, first, last, sex, age, look, visitor: c.visitor, reason: reason && say(reason),
    lives: { key: zone.key, name: zone.name, stratum: zone.stratum, home: house?.index ?? null, with: mate ? [mate.id] : [], address },
    civil: mate ? "married" : "single", spouse: mate?.id ?? null, family,
    job: { title: say(job), place: job.place, hours: c.hours },
    traits: traits.map(say), nerve, likes: say(likes), worry: say(worry), wish: say(wish), story: say(story),
    speech: { form: c.form, words: words.map(say), pace: say(pace) },
    favourites: {
      colour: COLOURS[shades[roll(shades.length)]],
      animal: say(ANIMALS.find((a) => a.key === animal) ?? pick(ANIMALS, c, roll)),
      food: say(FOODS.find((f) => f.key === food) ?? pick(FOODS, c, roll)),
    },
  };
}
