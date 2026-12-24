import test from "node:test";
import assert from "node:assert/strict";
import { describe, doingOf, DOING } from "../game/describe.mjs";
import { createMemory, EVENTS } from "../game/memory.mjs";
import { POSE } from "../game/citizens.mjs";
import { createClock } from "../game/clock.mjs";
import { yearDayOf } from "../game/calendar.mjs";

const both = (es, en) => ({ es, en });
const ZONE = { key: "restrepo", name: both("Restrepo", "Restrepo"), stratum: 2, tone: both("ruidoso y alegre", "loud and cheerful"), about: both("Casas de ladrillo y tiendas de esquina.", "Brick houses and corner shops.") };
const rosa = {
  id: 7, first: "Rosa", last: "Quintero", sex: "f", age: 34, look: 3, lives: { key: "restrepo", name: ZONE.name, stratum: 2 }, visitor: false,
  job: { title: both("panadera", "baker"), place: "bakery" }, family: both("dos hijos", "two children"), traits: [both("alegre", "cheerful"), both("curiosa", "curious")],
  nerve: "brave", likes: both("la salsa", "salsa music"), worry: both("el arriendo", "the rent"), wish: both("abrir su propio horno", "to open her own bakery"),
  story: both("Su perro Canela no aparece desde el lunes.", "Her dog Canela has been missing since Monday."), speech: { form: "usted", words: [both("sumercé", "sumercé"), both("qué pena", "so sorry")], pace: both("rápido", "fast") },
};
const DRESS = { sex: "f", outfit: "dress", head: "long", skin: "tan", hair: "black", top: "red", bottom: "navy" };
const where = { zone: ZONE, side: "south", on: "sidewalk", near: [{ kind: "drugstore", name: both("la droguería", "the drugstore"), metres: 60, blocks: 1, dir: "north", zone: "restrepo" }] };
const neighbour = { first: "Álvaro", last: "Ruiz", sex: "m", age: 70, job: { title: both("pensionado", "retired"), place: null } };
const person = { id: 7, look: 3 };

const DAY = 1_440_000, HOUR = 60000, T = 100 * DAY + 12 * HOUR; // game time: noon of day 100

async function memoryWith(...events) {
  const clock = { t: T }, m = createMemory({ storage: { get: async () => null }, now: () => clock.t });
  await m.load();
  for (const what of events) m.note(person.id, what, ZONE.name);
  clock.t += 2 * DAY;
  m.clock = clock;
  return m;
}
const usual = await memoryWith("hit", "beat_kino");
const full = (lang, over = {}) => describe(person, { who: rosa, look: DRESS, where, doing: "crossing", memory: usual, people: [neighbour], ...over }, lang);

test("says everything, in both languages", () => {
  const es = full("es"), en = full("en");
  assert.equal(es.card[0], "Rosa Quintero, 34 años");
  assert.equal(en.card[0], "Rosa Quintero, 34");
  for (const s of ["Rosa Quintero", "34 años", "mujer", "piel trigueña", "pelo largo negro", "vestido rojo", "Restrepo", "estrato 2", "andén", "droguería", "60 m al norte", "cruzando", "Kino le pegó", "Le ganó una pelea a Kino", "hace 2 días", "en el sur de la ciudad", "orgullosa", "panadera", "dos hijos", "alegre", "valiente", "salsa", "arriendo", "horno", "Canela", "usted", "sumercé", "Álvaro Ruiz"]) assert.ok(es.facts.includes(s), `es: ${s}\n${es.facts}`);
  for (const s of ["woman", "tan skin", "long black hair", "red dress", "stratum 2", "sidewalk", "60 m north", "crossing", "Kino hit her", "won a fight against Kino", "2 days ago", "proud", "baker", "Canela", "Álvaro Ruiz"]) assert.ok(en.facts.includes(s), `en: ${s}\n${en.facts}`);
  assert.ok(!es.facts.includes("azul oscuro"), "a dress hides the bottom colour");
});

test("clothes follow the drawing", () => {
  const look = (o) => full("es", { look: { ...DRESS, ...o } }).facts;
  assert.match(look({ outfit: "skirt", top: "white", bottom: "olive" }), /camiseta blanca y falda verde oliva/);
  assert.match(look({ outfit: "shorts", bottom: "charcoal" }), /camiseta roja y pantaloneta gris oscura/);
  assert.match(look({ outfit: "pants", bottom: "navy" }), /camiseta roja y pantalón azul oscuro/);
  assert.match(look({ head: "cap", cap: "yellow", hair: undefined }), /gorra amarilla/);
  assert.match(full("en", { look: { ...DRESS, top: "orange", outfit: "pants" } }).facts, /an orange top and navy blue trousers/);
});

test("a man, a visitor, somebody Kino has never met", async () => {
  const who = { ...rosa, first: "Jairo", sex: "m", visitor: true, nerve: "shy", lives: { key: "chico", name: both("Chicó", "Chicó"), stratum: 5 } };
  const { facts, card } = full("es", { who, look: { ...DRESS, sex: "m", outfit: "pants", head: "short" }, memory: await memoryWith(), doing: "standing" });
  for (const s of ["hombre", "de pie", "tímido", "De visita", "Vive en Chicó", "Nunca ha tratado con Kino"]) assert.ok(facts.includes(s), `${s}\n${facts}`);
  assert.doesNotMatch(facts, /mujer|quieta|tímida|vestido/);
  assert.ok(!card.join("\n").includes("Con Kino"));
});

test("within its limits, never undefined, unknown things left out", async () => {
  const long = both("muy ".repeat(200), "very ".repeat(200));
  const huge = { ...rosa, family: long, likes: long, worry: long, wish: long, story: long, job: { title: long } };
  const all = await memoryWith(...EVENTS);
  for (const lang of ["es", "en"]) {
    for (const ctx of [{ who: huge, memory: all, people: Array(40).fill(neighbour) }, { who: { first: "Ana", last: "Gil", sex: "f", age: 20 }, look: undefined, where: undefined, doing: null, memory: undefined, people: undefined }, { where: { near: [] }, who: { ...rosa, speech: {}, traits: [], job: {} }, look: {} }, {}]) {
      const { card, facts } = full(lang, ctx);
      assert.ok(facts.length <= 1400, `${facts.length}`);
      assert.ok(card.length >= 1 && card.length <= 7 && card.every((l) => l.length > 0 && l.length <= 48), card.join("|"));
      assert.doesNotMatch(facts + card.join(" "), /undefined|null|NaN|\[object|: *\.|  /);
      assert.ok(facts.includes(ctx.who?.first ?? "Rosa"));
    }
  }
});

test("what they are doing", () => {
  const p = { pose: POSE.NONE, move: 0, curb: -1, scared: 0, sink: 0 }, fight = { foe: null };
  const is = (o, expected, f = fight, on) => assert.equal(doingOf({ ...p, ...o }, f, on), expected);
  is({}, "standing");
  is({ move: 1 }, "walking");
  is({ move: 1 }, "crossing", fight, "crosswalk");
  is({ curb: 12 }, "waiting to cross");
  is({ scared: 500, move: 1 }, "running away");
  is({ pose: POSE.DOWN, move: 4 }, "on the floor");
  is({ pose: POSE.DOWN, move: 4, out: 5000, by: "out" }, "unconscious");
  is({ pose: POSE.HURT, move: 4, out: 500, by: "out" }, "startled");
  for (const pose of [POSE.GUARD, POSE.PUNCH, POSE.HURT, POSE.NONE]) is({ pose, move: 4, by: "brawl" }, "fighting");
  is({ move: 1, after: 3000 }, "going after Kino");
  is({ move: 1, after: 3000 }, "going after Kino", fight, "crosswalk");
  is({ move: 4 }, "startled");
  is({ pose: POSE.HURT, move: 4 }, "startled");
  is({ move: 2 }, "startled");
  is({ sink: 0.5, move: 5 }, null);
  const foe = { ...p, move: 4, pose: POSE.GUARD };
  assert.equal(doingOf(foe, { foe }), "fighting Kino");
  for (const d of DOING) assert.ok(full("es", { doing: d }).facts.length);
});

test("a brawl, a chase and lying unconscious, as the card says them", () => {
  const freddy = { ...neighbour, id: 90, first: "Freddy" }, line = (lang, over) => full(lang, { people: [neighbour, freddy], ...over });
  for (const [lang, doing, says, tells] of [["es", "fighting", "Peleando con Freddy", "En este momento está peleando con Freddy"], ["en", "fighting", "Fighting with Freddy", "At this moment she is fighting with Freddy"],
    ["es", "unconscious", "Inconsciente", "está inconsciente"], ["en", "unconscious", "Unconscious", "she is unconscious"],
    ["es", "going after Kino", "Persiguiendo a Kino", "está persiguiendo a Kino"], ["en", "going after Kino", "Going after Kino", "she is going after Kino"]]) {
    const { card, facts } = line(lang, { doing, rival: 90 });
    assert.ok(card.some((l) => l.startsWith(says + " · ")), card.join(" | "));
    assert.ok(facts.includes(tells), facts);
  }
  assert.match(line("es", { doing: "fighting", rival: 91 }).card.join(" | "), /Peleando con alguien del barrio/, "nobody we know");
});

test("what they are doing, from the real people", async () => {
  const { createCitizens, KIND } = await import("../game/citizens.mjs");
  const citizens = createCitizens({ cols: 16, rows: 16, kinds: new Uint8Array(256).fill(KIND.WALK), max: 1 });
  const area = { x: 0, y: 0, w: 512, h: 512 };
  citizens.fill(area);
  const p = citizens.at(0);
  citizens.update(16, { x: -999, y: -999, vx: 0, vy: 0 }, area, area);
  assert.equal(doingOf(p, {}), "walking");
  citizens.hold(p);
  assert.equal(doingOf(p, {}), "startled");
  citizens.flee(p, 0, 0, 1000);
  assert.equal(doingOf(p, {}), "running away");
});

test("at a landmark they are there, not 0 m away", () => {
  const there = { ...where, on: "plaza", near: [{ kind: "plaza", name: both("la plaza", "the plaza"), metres: 0, dir: "east" }, ...where.near] };
  const es = full("es", { where: there, memory: undefined }), en = full("en", { where: there, memory: undefined });
  assert.ok(es.facts.includes("Está en la plaza."), es.facts);
  assert.equal(es.facts.split("en la plaza").length, 2, "said once");
  assert.ok(en.facts.includes("She is at the plaza."), en.facts);
  assert.ok(es.card.includes("En la plaza") && en.card.includes("At the plaza"), es.card.join("|"));
  assert.doesNotMatch(es.facts + es.card + en.facts + en.card, /\b0 m/);
});

test("English reads in full sentences", () => {
  const { facts } = full("en");
  assert.ok(facts.includes("Right now she is in Restrepo, in the south of the city, on the sidewalk."), facts);
  assert.ok(facts.includes("At this moment she is crossing the street."), facts);
});

test("pride lasts while Kino is not disliked, and 8 days", async () => {
  const proud = (memory) => full("es", { memory }).facts.includes("orgullosa");
  assert.ok(!proud(await memoryWith("beat_kino", "hit", "hit", "hit", "ran_away")));
  const m = await memoryWith("beat_kino");
  assert.ok(proud(m));
  m.clock.t += 7 * DAY;
  assert.ok(!proud(m));
});

test("never says they have not met him unless that is known", async () => {
  const never = (memory) => full("es", { memory }).facts.includes("Nunca ha tratado");
  assert.ok(never(await memoryWith()));
  assert.ok(!never(createMemory({ storage: {}, now: () => 0 })), "not loaded");
  const small = createMemory({ storage: { get: async () => null }, now: () => 0, max: 1 });
  await small.load();
  small.note(98, "hit"); small.note(99, "hit");
  assert.ok(!never(small), "somebody was forgotten");
});

test("how long ago by the game's clock, and a drowned neighbour has no count", async () => {
  const m = await memoryWith("neighbour_drowned", "neighbour_drowned", "bumped");
  const after = (ms) => { m.clock.t = T + ms; return full("es", { memory: m }).facts; };
  assert.match(after(2 * HOUR - 1), /se ahogó \(en Restrepo, hace un rato\)/);
  assert.match(after(2 * HOUR), /hace unas horas/);
  assert.match(after(12 * HOUR - 1000), /hace unas horas/);
  assert.match(after(12 * HOUR), /, ayer\)/);
  assert.match(after(36 * HOUR - 1000), /, ayer\)/);
  assert.match(after(36 * HOUR), /hace 2 días/);
  assert.doesNotMatch(after(0), /2 veces/);
  m.clock.t = T + DAY;
  assert.match(full("en", { memory: m }).facts, /, yesterday\)/);
});

test("no doubled punctuation nor line breaks from the data", async () => {
  const m = await memoryWith();
  m.note(person.id, "hit", "La\nEsquina?");
  const who = { ...rosa, first: "Rosa\n", story: both("¿Volverá el perro?", "Will the dog come back?"), wish: both("¡Ganar!", "To win!") };
  for (const lang of ["es", "en"]) {
    const { facts, card } = full(lang, { who, memory: m, where: { ...where, zone: { ...ZONE, about: both("Casas.\n\nTiendas…", "Houses.\nShops…") } } });
    assert.doesNotMatch(facts + card.join(" "), /[?!…]\.|\n|  /);
  }
});

const julian = { id: 9, first: "Julián", last: "Peña", sex: "m" };
const favourites = { colour: both("el rojo", "red"), animal: both("el perro", "the dog"), food: both("el ajiaco", "ajiaco") };
const settled = { ...rosa, civil: "married", spouse: 9, favourites, lives: { key: "cristobal", name: both("San Cristóbal", "San Cristóbal"), stratum: 2, address: { text: both("la casa amarilla de dos pisos, a una cuadra de la panadería", "the yellow two-storey house, 1 block from the bakery"), plate: "Calle 16 # 11-34" } } };

test("home, marriage and favourites, in both languages", () => {
  const es = full("es", { who: settled, people: [neighbour, julian] }), en = full("en", { who: settled, people: [neighbour, julian] });
  for (const s of ["Está casada con Julián Peña.", "Vive en la Calle 16 # 11-34, la casa amarilla de dos pisos, a una cuadra de la panadería, en San Cristóbal, estrato 2.", "Su color favorito es el rojo, su animal favorito, el perro, y su comida favorita, el ajiaco.", "Le gusta: la salsa.", "Conoce a sus vecinos: Álvaro Ruiz."]) assert.ok(es.facts.includes(s), `${s}\n${es.facts}`);
  for (const s of ["She is married to Julián Peña.", "Lives at Calle 16 # 11-34, the yellow two-storey house, 1 block from the bakery, in San Cristóbal, stratum 2.", "Her favourite colour is red, her favourite animal is the dog and her favourite food is ajiaco.", "Likes: salsa music."]) assert.ok(en.facts.includes(s), `${s}\n${en.facts}`);
  assert.deepEqual([es.card[1], es.card[2], es.card[6]], ["Panadera · casada", "Vive en San Cristóbal · Calle 16 # 11-34", "Le gustan: el rojo · el perro · el ajiaco"]);
  assert.deepEqual([en.card[1], en.card[2], en.card[6]], ["Baker · married", "Lives in San Cristóbal · Calle 16 # 11-34", "Likes: red · the dog · ajiaco"]);
  assert.equal(es.card.length, 7);
});

test("single, a spouse not at hand, no plate, one favourite, a long plate", () => {
  const who = { ...settled, sex: "m", civil: "single", spouse: undefined, job: {}, favourites: { food: favourites.food }, lives: { ...settled.lives, address: { text: settled.lives.address.text, plate: null } } };
  const es = full("es", { who }), en = full("en", { who });
  assert.ok(es.facts.includes("Es soltero y vive solo.") && en.facts.includes("He is single and lives alone."), es.facts);
  assert.ok(es.facts.includes("Vive en la casa amarilla") && en.facts.includes("Lives in the yellow"), es.facts);
  assert.ok(es.facts.includes("Su comida favorita es el ajiaco.") && en.facts.includes("His favourite food is ajiaco."), es.facts);
  assert.deepEqual([es.card[1], es.card[2], es.card.at(-1)], ["Soltero", "Vive en San Cristóbal", "Le gustan: el ajiaco"]);
  assert.ok(full("es", { who: { ...settled, spouse: 1234 } }).facts.includes("Está casada."));
  const alley = full("es", { who: { ...settled, lives: { ...settled.lives, address: { plate: "Callejón La Esperanza # 6" } } } });
  assert.ok(alley.facts.includes("Vive en el Callejón La Esperanza # 6, en San Cristóbal"), alley.facts);
  const long = full("es", { who: { ...settled, visitor: true, lives: { ...settled.lives, address: { plate: "Avenida Circunvalar # 11-43" } } } });
  assert.equal(long.card[2], "De visita; vive en San Cristóbal");
});

test("the street they are on, and the outskirts", () => {
  const out = { ...where, street: both("Calle 16 con Carrera 7", "Calle 16 with Carrera 7"), zone: { ...ZONE, outskirts: true, where: both("a las afueras, al sur de la ciudad", "on the southern outskirts") } };
  assert.ok(full("es", { where: out }).facts.includes("Ahora está en Restrepo, en la Calle 16 con Carrera 7, a las afueras, al sur de la ciudad, en el andén."), full("es", { where: out }).facts);
  assert.ok(full("en", { where: out }).facts.includes("Right now she is in Restrepo, on Calle 16 with Carrera 7, on the southern outskirts, on the sidewalk."), full("en", { where: out }).facts);
  assert.ok(full("es", { where: { ...where, zone: { ...ZONE, outskirts: true } } }).facts.includes("a las afueras"));
});

test("when it does not all fit, tastes go before who, home, Kino and what is on their mind", () => {
  const filler = both("muy ".repeat(120), "very ".repeat(120));
  const { facts } = full("es", { who: { ...settled, family: filler, worry: filler, wish: filler }, people: [julian] });
  assert.ok(facts.length <= 1400);
  for (const s of ["Vive en la Calle 16", "Está casada", "De Kino recuerda", "Canela", "Trata de usted", "color favorito"]) assert.ok(facts.includes(s), `${s}\n${facts}`);
});

// The parts of clock.mjs that describe reads.
const clockAt = (hour, minute, part, es, en) => ({ minuteOfDay: hour * 60 + minute, weekdayName: (l) => l === "es" ? "martes" : "Tuesday",
  partName: (l) => l === "es" ? es : en, text: (l) => `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a" : "p"}${l === "es" ? ". m." : "m"}` });

test("the day and the hour, noon and midnight included", () => {
  for (const [now, es, en] of [
    [clockAt(16, 20, "afternoon", "de la tarde", "in the afternoon"), "Es martes, 4:20 de la tarde.", "It is Tuesday, 4:20 in the afternoon."],
    [clockAt(12, 0, "afternoon", "de la tarde", "in the afternoon"), "Es martes, 12:00 del mediodía.", "It is Tuesday, 12:00 at midday."],
    [clockAt(0, 5, "early morning", "de la madrugada", "in the early hours"), "Es martes, 12:05 de la madrugada.", "It is Tuesday, 12:05 in the early hours."],
    [clockAt(1, 0, "early morning", "de la madrugada", "in the early hours"), "Es martes, 1:00 de la madrugada.", "It is Tuesday, 1:00 in the early hours."],
  ]) {
    assert.ok(full("es", { now }).facts.includes(es), full("es", { now }).facts);
    assert.ok(full("en", { now }).facts.includes(en), full("en", { now }).facts);
  }
});

test("the card adds the hour where it fits, and nothing without a clock", () => {
  const now = clockAt(16, 20, "afternoon", "de la tarde", "in the afternoon");
  assert.equal(full("es", { now }).card[3], "Cruzando la calle · Restrepo · 4:20 p. m.");
  assert.equal(full("en", { now }).card[3], "Crossing the street · Restrepo · 4:20 pm");
  assert.equal(full("es", { now, doing: null, where: undefined }).card[3], "4:20 p. m.");
  const far = { ...where, zone: { ...ZONE, name: both("El Barrio de Nombre Muy Largo", "A Very Long Neighbourhood Name") } };
  assert.equal(full("es", { now, where: far }).card[3], "Cruzando la calle");
  for (const missing of [undefined, null]) {
    const { card, facts } = full("es", { now: missing });
    assert.doesNotMatch(facts + card.join(" "), /Es martes|p\. m\./);
  }
});

test("two landmarks at 0 m: they are at the first, the other is not told", () => {
  for (const [a, b] of [["la cancha", "el parque"], ["la quebrada", "el puente"], ["el muelle", "el lago"]]) {
    const near = [{ kind: "court", name: a, metres: 0, dir: "east" }, { kind: "lake", name: b, metres: 0, dir: "east" }, ...where.near];
    const { facts, card } = full("es", { where: { ...where, near } });
    assert.ok(facts.includes(`Está en ${a}.`) && !facts.includes(b) && !/\b0 m/.test(facts + card), facts);
    assert.ok(facts.includes("Cerca: la droguería (60 m al norte)."), facts);
  }
});

test("article and number of every kind of street", () => {
  for (const [street, article] of [["Calle 16", "la"], ["Carrera 13", "la"], ["Avenida Kino", "la"], ["Avenida Circunvalar", "la"], ["Avenida de la Plaza", "la"], ["Diagonal del Lago", "la"],
    ["Transversal de la Loma", "la"], ["Callejón La Esperanza", "el"], ["Paseo del Guayacán", "el"], ["Escaleras de la Virgen", "las"]]) {
    const who = { ...settled, lives: { ...settled.lives, address: { plate: `${street} # 6` } } };
    const { facts } = full("es", { who, where: { ...where, street: both(street, street) } });
    assert.ok(facts.includes(`Vive en ${article} ${street} # 6, en San Cristóbal`), facts);
    assert.ok(facts.includes(`, en ${article} ${street},`), facts);
  }
});

test("a cut card line drops the whole item, and never ends in an article", () => {
  const tastes = { colour: "el azul turquesa", animal: "el perro criollo", food: "la bandeja paisa" };
  assert.equal(full("es", { who: { ...rosa, favourites: tastes } }).card.at(-1), "Le gustan: el azul turquesa · el perro criollo");
  const likes = "salir a caminar por todo el centro y por la plaza";
  const line = full("es", { who: { ...rosa, likes } }).card.at(-1);
  assert.equal(line, "Le gusta: salir a caminar por todo el centro…");
});

test("the ground and the landmark of the same kind are one place", () => {
  for (const [on, kind, name, said] of [["plaza", "plaza", "la plaza de la estatua", "en la plaza"], ["park", "park", "el parque", "en un parque"], ["bridge", "bridge", "el puente", "en el puente"], ["jetty", "jetty", "el muelle", "en un muelle"]]) {
    const { facts } = full("es", { where: { ...where, on, near: [{ kind, name, metres: 0 }] } });
    assert.ok(facts.includes(`Está en ${name}.`), facts);
    assert.equal(facts.split(said).length, `en ${name}`.startsWith(said) ? 2 : 1, facts);
  }
  assert.ok(full("es", { where: { ...where, on: "park", near: [{ kind: "playground", name: "los juegos infantiles", metres: 0 }] } }).facts.includes("en un parque"));
});

test("noon and midnight by their names", () => {
  for (const [h, m, es, en] of [[12, 0, "12:00 del mediodía", "12:00 at midday"], [12, 59, "12:59 del mediodía", "12:59 at midday"], [13, 0, "1:00 de la tarde", "1:00 in the afternoon"], [0, 0, "12:00 de la noche", "12:00 at midnight"], [0, 1, "12:01 de la madrugada", "12:01 in the early hours"]]) {
    const now = h < 6 ? clockAt(h, m, "early morning", "de la madrugada", "in the early hours") : clockAt(h, m, "afternoon", "de la tarde", "in the afternoon");
    assert.ok(full("es", { now }).facts.includes(`Es martes, ${es}.`), full("es", { now }).facts);
    assert.ok(full("en", { now }).facts.includes(`It is Tuesday, ${en}.`), full("en", { now }).facts);
  }
});

const spouseOf = (sex, first) => ({ id: 9, first, last: "Peña", sex });
const wife = { ...rosa, civil: "married", spouse: 9, nerve: "brave" };
// Events noted now, on the game's clock.
async function fresh(events, over = []) {
  const m = await memoryWith();
  for (const what of events) m.note(person.id, what, ZONE.name);
  for (const what of over) m.note(9, what, ZONE.name);
  return m;
}

test("how they feel and why, agreeing with their sex", async () => {
  for (const [events, sex, nerve, es, line, en, enLine] of [
    [["hit"], "f", "brave", "Está brava con Kino: Kino le pegó.", "Brava con Kino", "She is angry at Kino: Kino hit her.", "Angry at Kino"],
    [["hit"], "m", "stubborn", "Está bravo con Kino: Kino le pegó.", "Bravo con Kino", "He is angry at Kino: Kino hit him.", "Angry at Kino"],
    [["hit"], "f", "shy", "Le tiene miedo a Kino: Kino le pegó.", "Le tiene miedo a Kino", "She is afraid of Kino: Kino hit her.", "Afraid of Kino"],
  ]) {
    const who = { ...rosa, sex, nerve }, memory = await fresh(events);
    const a = full("es", { who, memory }), b = full("en", { who, memory });
    assert.ok(a.facts.includes(es), a.facts);
    assert.ok(a.facts.includes("Está triste por la pelea con Kino."), a.facts);
    assert.ok(b.facts.includes(en) && b.facts.includes("sad about the fight with Kino"), b.facts);
    assert.deepEqual([a.card[1], b.card[1]], [line, enLine]);
    assert.equal(a.card.length, 7);
    assert.ok(!a.card.join("|").includes("Triste"), "one mood on the card");
    assert.ok(!a.card.join("|").includes("Con Kino"));
  }
});

test("the manner of speaking follows the mood", async () => {
  const say = async (events, nerve) => full("es", { who: { ...rosa, nerve }, memory: await fresh(events) }).facts;
  assert.ok((await say(["hit"], "brave")).includes("Cuando habla de Kino se le nota la rabia."));
  assert.ok((await say(["hit"], "shy")).includes("Cuando habla de Kino le tiembla la voz."));
  assert.ok((await say([], "shy")).includes("Trata de usted.") && !(await say([], "shy")).includes("Cuando habla"));
});

test("sad for their partner, named when at hand", async () => {
  const memory = await fresh([], ["hit"]);
  for (const [people, es, line, en] of [
    [[spouseOf("m", "William")], "Está triste: a William, su esposo, le pegaron.", "Triste: a William le pegaron", "She is sad: William, her husband, was hit."],
    [[], "Está triste: a su pareja le pegaron.", "Triste: a su pareja le pegaron", "She is sad: her partner was hit."],
  ]) {
    const a = full("es", { who: wife, memory, people }), b = full("en", { who: wife, memory, people });
    assert.ok(a.facts.includes(es), a.facts);
    assert.ok(b.facts.includes(en), b.facts);
    assert.equal(a.card[1], line);
    assert.ok(a.facts.includes("Habla bajito y sin muchas ganas."), a.facts);
  }
  const husband = full("es", { who: { ...wife, sex: "m" }, memory, people: [spouseOf("f", "Luz")] });
  assert.ok(husband.facts.includes("a Luz, su esposa, le pegaron"), husband.facts);
});

test("angry or scared is never said to like him", async () => {
  const memory = await fresh(["hit", "beat_kino"]);
  const { facts, card } = full("es", { memory });
  assert.ok(facts.includes("Está brava con Kino") && facts.includes("orgullosa"), facts);
  assert.doesNotMatch(facts + card.join("|"), /le cae bien/);
});

test("pets, and the grass", () => {
  const pet = { kind: "dog", sex: "f", name: "Luna", coat: { key: "golden", es: "dorada", en: "golden" } };
  const of = (lang, p) => full(lang, { who: { ...rosa, pet: p }, memory: undefined }).facts;
  assert.ok(of("es", pet).includes("Tiene una perra dorada: Luna."), of("es", pet));
  assert.ok(of("en", pet).includes("She has a golden dog: Luna."), of("en", pet));
  const cat = { kind: "cat", sex: "m", name: "Tinto", coat: { key: "orange", es: "anaranjado", en: "orange" } };
  assert.ok(of("es", cat).includes("Tiene un gato anaranjado: Tinto.") && of("en", cat).includes("She has an orange cat: Tinto."), of("en", cat));
  assert.ok(of("es", { kind: "cat", sex: "f" }).includes("Tiene una gata."), of("es", { kind: "cat", sex: "f" }));
  assert.ok(of("es", null).includes("No tiene mascota.") && of("en", null).includes("She has no pet."));
  for (const none of [undefined, { kind: "iguana" }]) assert.doesNotMatch(of("es", none), /mascota|Tiene una? (perr|gat)/);
  assert.ok(full("es", { where: { ...where, on: "grass" } }).facts.includes("en el pasto"));
  assert.ok(full("en", { where: { ...where, on: "grass" } }).facts.includes("on the grass"));
});

const freddy = { id: 7001, first: "Freddy", last: "Rojas", sex: "m" };
async function struck(by, ...events) {
  const m = await memoryWith();
  for (const what of events) m.note(person.id, what, "el parque", by);
  return m;
}

test("what another citizen did is named, and is not Kino's", async () => {
  for (const [nerve, es, line, en] of [
    ["brave", "Le tiene rabia a Freddy, que le pegó en el parque.", "Brava con Freddy", "She is angry at Freddy, who hit her in el parque."],
    ["shy", "Le tiene miedo a Freddy, que le pegó en el parque.", "Le tiene miedo a Freddy", "She is afraid of Freddy, who hit her in el parque."],
  ]) {
    const who = { ...rosa, nerve }, memory = await struck(7001, "hit");
    const a = full("es", { who, memory, people: [freddy] }), b = full("en", { who, memory, people: [freddy] });
    assert.ok(a.facts.includes(es), a.facts);
    assert.ok(b.facts.includes(en), b.facts);
    assert.equal(a.card[1], line);
    for (const s of ["Nunca ha tratado con Kino.", "También recuerda: Freddy le pegó (en el parque, hace un rato).", "Está triste por la pelea con Freddy.", "habla de Freddy"]) assert.ok(a.facts.includes(s), `${s}\n${a.facts}`);
    assert.doesNotMatch(a.facts + a.card.join("|"), /De Kino recuerda|Con Kino|Kino le/);
  }
});

test("somebody not at hand is someone of the neighbourhood", async () => {
  const memory = await struck(5555, "hit", "beat_kino");
  const es = full("es", { memory }), en = full("en", { memory });
  for (const s of ["Le tiene rabia a alguien del barrio, que le pegó", "Le ganó una pelea a alguien del barrio", "Alguien del barrio le pegó"]) assert.ok(es.facts.includes(s), `${s}\n${es.facts}`);
  assert.equal(es.card[1], "Brava con alguien del barrio");
  assert.ok(en.facts.includes("angry at another neighbour"), en.facts);
  assert.doesNotMatch(es.facts, /orgullosa/);
});

test("Kino still counts beside somebody else's blow", async () => {
  const memory = await struck(7001, "hit");
  memory.note(person.id, "talked", "el parque");
  const { facts, card } = full("es", { memory, people: [freddy] });
  assert.ok(facts.includes("De Kino recuerda: Habló con Kino") && facts.includes("Kino le cae bien."), facts);
  assert.ok(card.includes("Con Kino: le cae bien"), card.join("|"));
});

test("a favourite that says «su» is joined like any other", () => {
  const favourites = { colour: "el rojo", animal: "los copetones", food: "su propio sancocho" };
  const facts = (f) => full("es", { who: { ...rosa, favourites: f } }).facts;
  assert.ok(facts(favourites).includes("Su color favorito es el rojo, su animal favorito, los copetones, y su comida favorita, su propio sancocho."), facts(favourites));
  assert.ok(facts({ food: "su propio sancocho" }).includes("Su comida favorita es su propio sancocho."));
});

test("no blow is told when there was none", async () => {
  for (const [events, nerve, es, en] of [
    [["ran_away"], "shy", "Quedó asustada por la pelea con Kino.", "She is frightened after the fight with Kino."],
    [["lost_to_kino"], "brave", "Quedó asustada por la pelea con Kino.", "She is frightened after the fight with Kino."],
    [["beat_kino"], "brave", "Está brava por la pelea con Kino.", "She is angry about the fight with Kino."],
  ]) {
    const who = { ...rosa, nerve }, memory = await fresh(events);
    const a = full("es", { who, memory }), b = full("en", { who, memory });
    assert.ok(a.facts.includes(es), a.facts);
    assert.ok(b.facts.includes(en), b.facts);
    assert.doesNotMatch(a.facts + b.facts, /le pegó|hit her/);
  }
  const memory = await fresh([], ["ran_away"]), people = [spouseOf("m", "William")];
  const a = full("es", { who: wife, memory, people }), b = full("en", { who: wife, memory, people });
  assert.ok(a.facts.includes("Está triste: William, su esposo, se metió en una pelea."), a.facts);
  assert.ok(b.facts.includes("She is sad: William, her husband, got into a fight."), b.facts);
  assert.equal(a.card[1], "Triste: William se metió en una pelea");
  assert.ok(full("es", { who: wife, memory, people: [] }).facts.includes("Está triste: su pareja se metió en una pelea."));
});

test("partners who fought each other are not told of the blow of her own fight", async () => {
  const memory = await memoryWith();
  memory.note(person.id, "beat_kino", "x", 9);
  memory.note(9, "hit", "x", person.id);
  const { facts } = full("es", { who: wife, memory, people: [spouseOf("m", "William")] });
  assert.doesNotMatch(facts, /le pegaron|Está triste: /);
  assert.ok(facts.includes("Está triste por la pelea con William."), facts);
});

test("widowed: who they lost is said, and nothing supposes them alive", async () => {
  const memory = await memoryWith();
  memory.note(person.id, "neighbour_drowned", both("el lago", "the lake"), 9);
  memory.note(9, "hit");
  const who = { ...wife, family: both("su esposo William, con quien lleva 3 años de casada", "her husband William"), wish: both("llevar a William al mar", "to take William to the sea") };
  const people = [spouseOf("m", "William")];
  const es = full("es", { who, memory, people }), en = full("en", { who, memory, people });
  assert.ok(es.facts.includes("Perdió a su esposo, William, en el lago."), es.facts);
  assert.ok(es.facts.includes("Está de luto."), es.facts);
  assert.ok(en.facts.includes("She lost her husband, William, in the lake.") && en.facts.includes("She is in mourning."), en.facts);
  assert.doesNotMatch(es.facts + es.card.join("|"), /casada|soltera|su esposo William|al mar|le pegaron|se metió/);
  assert.doesNotMatch(en.facts, /married|single|to the sea|was hit/);
  assert.deepEqual(es.card.slice(1, 3), ["Perdió a su esposo, William", "Panadera · viuda"]);
  assert.equal(es.facts.split("ahogó").length, 1);
  memory.clock.t += 80 * HOUR;
  const later = full("es", { who, memory, people });
  assert.ok(later.facts.includes("Perdió a su esposo, William") && !later.facts.includes("de luto"), later.facts);
  assert.ok(full("es", { who: { ...who, sex: "m" }, memory, people: [] }).facts.includes("Perdió a su pareja en el lago."));
});

test("a drowned neighbour by name, when at hand", async () => {
  const memory = await memoryWith();
  memory.note(person.id, "neighbour_drowned", "el lago", 7001);
  assert.ok(full("es", { memory, people: [freddy] }).facts.includes("Freddy se ahogó (en el lago"), full("es", { memory, people: [freddy] }).facts);
  assert.ok(full("es", { memory }).facts.includes("Alguien del barrio se ahogó"));
});

test("standing is not a character trait", () => {
  assert.ok(full("es", { doing: "standing" }).facts.includes("En este momento está de pie."));
  assert.ok(full("en", { doing: "standing" }).facts.includes("she is standing."));
});

const widowOf = async (over = {}) => {
  const memory = await memoryWith();
  memory.note(person.id, "neighbour_drowned", "el lago", 9);
  return { memory, who: { ...wife, ...over }, people: [spouseOf("m", "William"), neighbour] };
};

test("a widow keeps her children and her pet, part by part", async () => {
  const family = both("su esposo William, con quien lleva 3 años de casada; una hija en la casa: Salomé (7); un perro: Café", "her husband William, married 3 years; a daughter at home: Salomé (7); a dog: Café");
  const ctx = await widowOf({ family });
  assert.ok(full("es", ctx).facts.includes("Familia: una hija en la casa: Salomé (7); un perro: Café."), full("es", ctx).facts);
  assert.ok(full("en", ctx).facts.includes("Family: a daughter at home: Salomé (7); a dog: Café."), full("en", ctx).facts);
});

test("a widow's story and worry that name him are left out, the rest stays", async () => {
  const ctx = await widowOf({ story: both("William quiere pintar la casa.", "William wants to paint the house."), worry: both("que William llegue tarde", "that William is late"), wish: both("conocer el mar", "to see the sea") });
  const { facts } = full("es", ctx);
  assert.doesNotMatch(facts, /pintar la casa|llegue tarde|Tiene en la cabeza|Le preocupa/);
  assert.ok(facts.includes("Quisiera: conocer el mar."), facts);
});

test("who drowned is not a neighbour she knows, and mourning is said by itself", async () => {
  const memory = await memoryWith();
  memory.note(person.id, "neighbour_drowned", "el lago", 7001);
  const { facts } = full("es", { memory, people: [freddy, neighbour] });
  assert.ok(facts.includes("Conoce a sus vecinos: Álvaro Ruiz."), facts);
  const ctx = await widowOf();
  assert.ok(full("es", ctx).facts.includes("Está de luto.") && full("en", ctx).facts.includes("She is in mourning."), full("es", ctx).facts);
});

test("the feeling about Kino is told even with nothing of his to remember", async () => {
  const ctx = await widowOf();
  const { facts, card } = full("es", ctx);
  assert.ok(facts.includes("Desconfía de Kino."), facts);
  assert.ok(card.includes("Con Kino: desconfía") || card.length === 7, card.join("|"));
  const memory = await memoryWith();
  memory.note(person.id, "neighbour_drowned", "el lago", 7001);
  assert.ok(full("es", { memory }).card.includes("Con Kino: desconfía"));
  assert.doesNotMatch(full("es", { memory }).facts, /Nunca ha tratado con Kino/);
});

test("robbed: said by whom, with anger or fear", async () => {
  for (const [by, nerve, es, mood, en] of [
    ["kino", "brave", "Kino le robó la plata que llevaba", "Está brava con Kino: Kino le robó.", "Kino robbed her of the money she had"],
    [7001, "shy", "Freddy le robó la plata que llevaba", "Le tiene miedo a Freddy, que le robó en el parque.", "Freddy robbed her of the money she had"],
    [5555, "brave", "Alguien del barrio le robó la plata que llevaba", "Le tiene rabia a alguien del barrio, que le robó en el parque.", "Another neighbour robbed her of the money she had"],
  ]) {
    const memory = await memoryWith();
    memory.note(person.id, "robbed", "el parque", by);
    const who = { ...rosa, nerve }, a = full("es", { who, memory, people: [freddy] });
    assert.ok(a.facts.includes(es) && a.facts.includes(mood), a.facts);
    assert.ok(full("en", { who, memory, people: [freddy] }).facts.includes(en));
    assert.doesNotMatch(a.facts, /le pegó|por la pelea/);
  }
});

test("beaten and robbed: the mood tells both", async () => {
  for (const [by, es, en] of [
    ["kino", "Le tiene miedo a Kino: Kino le pegó y le robó.", "She is afraid of Kino: Kino hit her and robbed her."],
    [7001, "Le tiene miedo a Freddy, que le pegó y le robó en el parque.", "She is afraid of Freddy, who hit her and robbed her in el parque."],
  ]) {
    const memory = await memoryWith();
    for (const what of ["hit", "lost_to_kino", "robbed"]) memory.note(person.id, what, "el parque", by);
    const a = full("es", { memory, people: [freddy] }), b = full("en", { memory, people: [freddy] });
    assert.ok(a.facts.includes(es), a.facts);
    assert.ok(b.facts.includes(en), b.facts);
  }
});

// Person 7 was born on day 195 (Sunday 16 July), 9 on day 325 (26 November).
async function dated(day, hour = 16, over = {}) {
  const now = createClock({ storage: {}, start: day * 1440 + hour * 60 + 20 });
  const memory = createMemory({ storage: { get: async () => null }, now: () => now.ms });
  await memory.load();
  const who = { ...rosa, age: 40, civil: "married", spouse: 9, ...over };
  const ctx = { who, memory, now, people: [spouseOf("f", "Diana")] };
  return { memory, now, es: () => full("es", ctx), en: () => full("en", ctx) };
}

test("the date is always told, and when their birthday is", async () => {
  const far = await dated(73);
  assert.ok(far.es().facts.includes("Hoy es jueves 14 de marzo, 4:20 de la tarde. Cumple años el 16 de julio."), far.es().facts);
  assert.ok(far.en().facts.includes("Today is Thursday 14 March, 4:20 in the afternoon. Birthday on 16 July."), far.en().facts);
  for (const [day, es, en] of [[188, "Cumple años en 7 días.", "Birthday in 7 days."], [194, "Cumple años mañana.", "Birthday tomorrow."], [187, "Cumple años el 16 de julio.", "Birthday on 16 July."], [196, "Cumple años el 16 de julio.", "Birthday on 16 July."]]) {
    const d = await dated(day);
    assert.ok(d.es().facts.includes(es) && d.en().facts.includes(en), `${day} ${d.es().facts}`);
    assert.doesNotMatch(d.es().card.join("|"), /cumple/);
  }
});

test("their age goes up on each birthday since day 0", async () => {
  for (const [day, age] of [[194, 40], [195, 41], [196, 41], [555, 42]]) {
    const d = await dated(day);
    assert.equal(d.es().card[0], `Rosa Quintero, ${age} años`);
    assert.ok(d.es().facts.includes(`una mujer de ${age} años`) && d.en().facts.includes(`${age} years old`), `${day}`);
  }
});

test("on the day: happy, and the card says it", async () => {
  const d = await dated(195);
  const es = d.es(), en = d.en();
  assert.equal(es.card[1], "¡Hoy cumple 41 años!");
  assert.equal(en.card[1], "Turns 41 today!");
  assert.ok(es.facts.includes("Hoy es su cumpleaños: cumple 41 años.") && es.facts.includes("Está feliz.") && es.facts.includes("Habla con una sonrisa."), es.facts);
  assert.ok(en.facts.includes("Today is her birthday: she turns 41.") && en.facts.includes("She is happy."), en.facts);
});

test("on the spouse's day", async () => {
  const d = await dated(325);
  assert.equal(d.es().card[1], "Contenta: hoy cumple años Diana");
  assert.ok(d.es().facts.includes("Está contenta: hoy cumple años su esposa, Diana."), d.es().facts);
  assert.ok(d.en().facts.includes("She is glad: it is her wife Diana's birthday."), d.en().facts);
});

test("struck on their birthday they say so", async () => {
  const d = await dated(195);
  d.memory.note(person.id, "hit", "el parque");
  const es = d.es(), en = d.en();
  assert.ok(es.facts.includes("Está brava con Kino: Kino le pegó, ¡y en su cumpleaños!"), es.facts);
  assert.ok(en.facts.includes("She is angry at Kino: Kino hit her, and on her birthday!"), en.facts);
  assert.doesNotMatch(es.facts, /Está feliz|sonrisa/);
  assert.deepEqual(es.card.slice(1, 3), ["¡Hoy cumple 41 años!", "Brava con Kino"]);
  const before = await dated(194);
  before.memory.note(person.id, "hit");
  assert.ok(!before.es().facts.includes("cumpleaños!"));
});

test("the date does not push out who they are", async () => {
  const long = both("muy ".repeat(200), "very ".repeat(200)), d = await dated(195, 16, { family: long, story: long, worry: long });
  const { facts } = d.es();
  assert.ok(facts.length <= 1400);
  for (const s of ["mujer de 41 años", "piel trigueña", "Oficio: panadera", "Vive en Restrepo", "Hoy es domingo 16 de julio", "Hoy es su cumpleaños"]) assert.ok(facts.includes(s), `${s}\n${facts}`);
});

test("no joy said beside mourning, fear or anger", async () => {
  const widow = await dated(195);
  widow.memory.note(person.id, "neighbour_drowned", "x", 9);
  assert.ok(widow.es().facts.includes("Está de luto."));
  assert.doesNotMatch(widow.es().facts, /Está feliz|sonrisa/);
  const scared = await dated(195, 16, { nerve: "shy" });
  scared.memory.note(person.id, "hit");
  assert.doesNotMatch(scared.es().facts, /Está feliz/);
  const angry = await dated(325);
  angry.memory.note(person.id, "hit");
  assert.doesNotMatch(angry.es().facts, /Está contenta|hoy cumple años/);
  assert.equal(angry.es().card[1], "Brava con Kino");
});

test("their own day and their partner's are not mistaken", async () => {
  const own = (await dated(195)).es(), theirs = (await dated(325)).es();
  assert.doesNotMatch(own.facts + own.card.join("|"), /Contenta|contenta/);
  assert.doesNotMatch(theirs.card.join("|"), /¡Hoy/);
  assert.ok(own.facts.includes("Habla con una sonrisa."));
  assert.doesNotMatch(theirs.facts, /sonrisa/);
});

test("on their birthday only what happened on it", async () => {
  const robbed = await dated(195);
  robbed.memory.note(person.id, "robbed", "x");
  assert.ok(robbed.es().facts.includes("Kino le robó, ¡y en su cumpleaños!"), robbed.es().facts);
  const eve = await dated(194, 23);
  eve.memory.note(person.id, "hit", "x", 7001);
  eve.memory.note(person.id, "hit");
  eve.now.advance(2 * HOUR); // the birthday has begun; he fought the neighbour again, without a blow
  eve.memory.note(person.id, "ran_away", "x", 7001);
  assert.doesNotMatch(eve.es().facts, /cumpleaños!/);
});

test("a couple born the same day: said once", async () => {
  const d = await dated(195, 16, { spouse: 281 });
  const es = d.es(), en = d.en();
  assert.ok(es.facts.includes("Hoy cumplen años los dos: cumple 41 años."), es.facts);
  assert.ok(en.facts.includes("They both have a birthday today: she turns 41."), en.facts);
  assert.doesNotMatch(es.facts + es.card.join("|"), /Está contenta|Contenta|Hoy es su cumpleaños/);
  assert.deepEqual([es.card[1], en.card[1]], ["¡Hoy cumplen años los dos!", "Both have a birthday today!"]);
});

test("a robbery seen names who was robbed; who is without money says so on the card, never how much", async () => {
  const memory = await memoryWith();
  memory.note(person.id, "saw_robbery", "el parque", 7001);
  assert.ok(full("es", { memory, people: [freddy] }).facts.includes("Vio a Kino robar a Freddy (en el parque"), full("es", { memory, people: [freddy] }).facts);
  assert.ok(full("en", { memory, people: [freddy] }).facts.includes("She saw Kino rob Freddy"));
  assert.ok(full("es", { memory }).facts.includes("Vio a Kino robar a alguien del barrio"));
  assert.ok(full("es", { broke: true }).card.includes("Le robaron, anda sin un peso"));
  assert.ok(full("en", { broke: true }).card.includes("Got robbed, not a peso left"));
  assert.ok(!full("es").card.some((line) => /peso/.test(line)));
});

test("their car dented: said in both languages, of her and of him, with anger or fear", async () => {
  for (const [sex, nerve, blow, es, mood, en, moodEn] of [
    ["f", "brave", false, "Kino le abolló el vehículo", "Está brava con Kino: Kino le abolló el vehículo.", "Kino dented her vehicle", "She is angry at Kino: Kino dented her vehicle."],
    ["m", "brave", false, "Kino le abolló el vehículo", "Está bravo con Kino: Kino le abolló el vehículo.", "Kino dented his vehicle", "He is angry at Kino: Kino dented his vehicle."],
    ["f", "shy", true, "Kino le abolló el vehículo", "Le tiene miedo a Kino: Kino le pegó y le abolló el vehículo.", "Kino dented her vehicle", "She is afraid of Kino: Kino hit her and dented her vehicle."],
    ["m", "shy", true, "Kino le abolló el vehículo", "Le tiene miedo a Kino: Kino le pegó y le abolló el vehículo.", "Kino dented his vehicle", "He is afraid of Kino: Kino hit him and dented his vehicle."],
  ]) {
    const memory = await memoryWith(), who = { ...rosa, sex, nerve };
    if (blow) memory.note(person.id, "hit", "el parque");
    memory.note(person.id, "car", "el parque");
    const a = full("es", { who, memory }).facts, b = full("en", { who, memory }).facts;
    for (const text of [es, mood]) assert.ok(a.includes(text), `${text} | ${a}`);
    for (const text of [en, moodEn]) assert.ok(b.includes(text), `${text} | ${b}`);
  }
});

test("beside their car: said so", () => {
  const p = { pose: POSE.NONE, move: 4, curb: -1, scared: 0, sink: 0, by: "car" };
  assert.equal(doingOf(p, { foe: null }), "by their vehicle");
  assert.ok(DOING.includes("by their vehicle"));
  assert.ok(full("es", { doing: "by their vehicle" }).facts.includes("junto a su vehículo"));
  assert.ok(full("en", { doing: "by their vehicle" }).facts.includes("by her vehicle"));
});

test("what they are at that hour is said while nothing else is going on, whole or without its end, with the hour if it fits", () => {
  const clock = createClock({ storage: { get: async () => null, set: async () => {} }, start: 750 }), to = both("Va para la panadería, a comer pan", "On her way to the bakery, to buy bread");
  const line = (stage, over = {}, lang = "es") => full(lang, { stage, doing: "walking", now: clock, ...over });
  assert.ok(line(to).card.includes("Va para la panadería, a comer pan · 12:30 p. m."), line(to).card.join("\n"));
  assert.ok(line(to).facts.includes("Va para la panadería, a comer pan."));
  const full48 = both("Va para la droguería, a reclamar una fórmula", "x");
  assert.ok(line(full48).card.includes("Va para la droguería, a reclamar una fórmula"), "with no room for the hour");
  assert.ok(line(to, {}, "en").card.some((l) => l.startsWith("On her way to the bakery")));
  const long = both("Está conversando con los vecinos, cerca de la casa", "x");
  assert.ok(line(long).card.some((l) => l.startsWith("Está conversando con los vecinos ·")), line(long).card.join("\n"));
  assert.ok(line(both("Cenando", "x")).card.includes("Cenando · Restrepo · 12:30 p. m."));
  for (const doing of ["fighting Kino", "unconscious"]) assert.ok(!line(to, { doing }).card.join().includes("panadería,"), doing);
  assert.ok(line(null).card.includes("Caminando · Restrepo · 12:30 p. m."));
});

test("run over by Kino, or their car stolen: the card's text names him, in both languages, of her and of him; by another car it does not", async () => {
  for (const [sex, nerve, blow, what, es, mood, en, moodEn] of [
    ["f", "brave", false, "run_over", "Kino la atropelló con un carro", "Está brava con Kino: Kino la atropelló con un carro.", "Kino ran her over with a car", "She is angry at Kino: Kino ran her over with a car."],
    ["m", "shy", true, "run_over", "Kino lo atropelló con un carro", "Le tiene miedo a Kino: Kino le pegó y lo atropelló con un carro.", "Kino ran him over with a car", "He is afraid of Kino: Kino hit him and ran him over with a car."],
    ["f", "shy", true, "stole_car", "Kino le robó el vehículo", "Le tiene miedo a Kino: Kino le pegó y le robó el vehículo.", "Kino stole her vehicle", "She is afraid of Kino: Kino hit her and stole her vehicle."],
    ["m", "brave", false, "stole_car", "Kino le robó el vehículo", "Está bravo con Kino: Kino le robó el vehículo.", "Kino stole his vehicle", "He is angry at Kino: Kino stole his vehicle."],
  ]) {
    const memory = await memoryWith(), who = { ...rosa, sex, nerve };
    if (blow) memory.note(person.id, "hit", "el parque");
    memory.note(person.id, what, "el parque", "kino", null, what === "run_over");
    const a = full("es", { who, memory }).facts, b = full("en", { who, memory }).facts;
    for (const text of [`${es} (`, mood]) assert.ok(a.includes(text), `${text} | ${a}`);
    for (const text of [`${en} (`, moodEn]) assert.ok(b.includes(text), `${text} | ${b}`);
    const line = nerve === "shy" ? [`Con miedo: ${es}`, `Afraid: ${en}`] : [`${sex === "f" ? "Brava" : "Bravo"}: ${es}`, `Angry: ${en}`];
    assert.ok(full("es", { who, memory }).card.includes(line[0]) && full("en", { who, memory }).card.includes(line[1]), full("es", { who, memory }).card.join(" | "));
  }
  for (const by of ["kino", null]) {
    const memory = await memoryWith();
    memory.note(person.id, "run_over", "el parque", by);
    const { facts } = full("es", { who: rosa, memory });
    assert.ok(facts.includes("La atropelló un carro") && !facts.includes("con un carro"), facts);
  }
});

test("whatever they can remember of him has its words, in both languages", async () => {
  for (const what of EVENTS) for (const [lang, label] of [["es", "De Kino recuerda"], ["en", "Remembers about Kino"]]) {
    const memory = await memoryWith();
    memory.note(person.id, what, "el parque", what === "saw_robbery" ? 7001 : "kino");
    assert.ok(full(lang, { memory, people: [freddy] }).facts.includes(label), `${what}, ${lang}`);
  }
});

// Trust: what is shown of them, by how well they know him (0 stranger, 1 known, 2 trusted, 3 friend).
const kids = both("dos hijos, Samuel y Sara", "two children, Samuel and Sara");
const paired = { ...settled, family: kids };
const errand = both("Va para la panadería", "Heading to the bakery");
const stages = async (events, over, lang, nowMs) => {
  const memory = await memoryWith(...events);
  if (nowMs !== undefined) { memory.clock.t = nowMs; memory.note(person.id, "talked"); }
  const of = (trust, more) => full(lang, { who: paired, people: [neighbour, julian], memory, doing: "walking", stage: errand, ...over, trust, ...more });
  return [of(0), of(1), of(2), of(3), of];
};

test("the card shows what he has learnt: married, on their birthday", async () => {
  const ms = yearDayOf(person.id) * DAY + DAY / 2, now = { ...clockAt(16, 20, "afternoon", "de la tarde", "in the afternoon"), ms };
  for (const [lang, expected] of [
    ["es", [
      ["Mujer de unos 40 años", "Caminando · Restrepo · 4:20 p. m.", "Cerca: la droguería (60 m)", "Con Kino: le cae bien"],
      ["Rosa Quintero, 35 años", "¡Hoy cumple 35 años!", "Panadera", "Vive en San Cristóbal", "Va para la panadería · Restrepo · 4:20 p. m.", "Cerca: la droguería (60 m)", "Con Kino: conocida"],
      ["Rosa Quintero, 35 años", "¡Hoy cumple 35 años!", "Panadera · casada", "Vive en San Cristóbal · Calle 16 # 11-34", "Va para la panadería · Restrepo · 4:20 p. m.", "Cerca: la droguería (60 m)", "Con Kino: de confianza"],
      ["Rosa Quintero, 35 años", "¡Hoy cumple 35 años!", "Panadera · casada", "Vive en San Cristóbal · Calle 16 # 11-34", "Va para la panadería · Restrepo · 4:20 p. m.", "Cerca: la droguería (60 m)", "Con Kino: amiga"],
    ]],
    ["en", [
      ["Woman, about 40", "Walking · Restrepo · 4:20 pm", "Nearby: the drugstore (60 m)", "With Kino: likes him"],
      ["Rosa Quintero, 35", "Turns 35 today!", "Baker", "Lives in San Cristóbal", "Heading to the bakery · Restrepo · 4:20 pm", "Nearby: the drugstore (60 m)", "With Kino: knows him"],
      ["Rosa Quintero, 35", "Turns 35 today!", "Baker · married", "Lives in San Cristóbal · Calle 16 # 11-34", "Heading to the bakery · Restrepo · 4:20 pm", "Nearby: the drugstore (60 m)", "With Kino: trusts him"],
      ["Rosa Quintero, 35", "Turns 35 today!", "Baker · married", "Lives in San Cristóbal · Calle 16 # 11-34", "Heading to the bakery · Restrepo · 4:20 pm", "Nearby: the drugstore (60 m)", "With Kino: friend"],
    ]],
  ]) {
    const [a, b, c, d, of] = await stages([], { now }, lang, ms);
    assert.deepEqual([a, b, c, d].map((x) => x.card), expected);
    assert.equal(of(0, { named: true }).card[0], expected[1][0]);
    assert.equal(of(0, { named: true }).facts, a.facts);
    assert.ok(a.facts.includes(lang === "es" ? "Hoy es su cumpleaños" : "Today is her birthday"), "a birthday of today is always said");
    assert.deepEqual(d.facts, of(null).facts);
  }
});

test("the facts and the card keep what he has not been told", async () => {
  const secrets = ["Julián", "Samuel", "Sara", "Calle 16", "Canela", "arriendo", "horno"];
  const now = { ...clockAt(16, 20, "afternoon", "de la tarde", "in the afternoon"), ms: (yearDayOf(person.id) + 20) * DAY };
  const [a, b, c, d, of] = await stages(["talked"], { now }, "es");
  for (const x of [a, b]) for (const s of secrets) assert.ok(!(x.facts + x.card.join("|")).includes(s), `${s}\n${x.facts}`);
  for (const s of ["Oficio", "Le gusta: la salsa", "Conoce a sus vecinos", "Cumple años"]) assert.ok(!a.facts.includes(s) && b.facts.includes(s), `${s}\n${a.facts}\n${b.facts}`);
  for (const s of ["Rosa Quintero", "Vive en San Cristóbal", "piel trigueña", "alegre", "Trata de usted", "sumercé", "color favorito", "Ahora está", "Va para la panadería", "Habló con Kino"]) assert.ok(a.facts.includes(s), `${s}\n${a.facts}`);
  for (const s of ["Está casada con Julián Peña", "Familia: dos hijos", "Calle 16", "estrato 2"]) assert.ok(!b.facts.includes(s) && c.facts.includes(s), `${s}\n${c.facts}`);
  for (const s of ["Canela", "arriendo", "horno"]) assert.ok(!c.facts.includes(s) && d.facts.includes(s), `${s}\n${d.facts}`);
  assert.equal(d.facts, of(null).facts);
});

test("whoever lost their partner does not name them until trusted", async () => {
  const m = await memoryWith("talked");
  m.note(person.id, "neighbour_drowned", ZONE.name, julian.id);
  const of = (lang, trust) => full(lang, { who: paired, people: [neighbour, julian], memory: m, doing: "walking", trust });
  for (const [lang, mourning, lost, first, job, home, near] of [
    ["es", "Está de luto", "Perdió a su esposo, Julián", "Mujer de unos 30 años", "Panadera", "Vive en San Cristóbal", "Cerca: la droguería (60 m)"],
    ["en", "She is in mourning", "She lost her husband, Julián", "Woman, about 30", "Baker", "Lives in San Cristóbal", "Nearby: the drugstore (60 m)"],
  ]) {
    const name = lang === "es" ? "Rosa Quintero, 34 años" : "Rosa Quintero, 34", walking = lang === "es" ? "Caminando · Restrepo" : "Walking · Restrepo";
    const widow = `${job} · ${lang === "es" ? "viuda" : "widowed"}`, address = `${home} · Calle 16 # 11-34`, kino = lang === "es" ? "Con Kino: " : "With Kino: ";
    const words = lang === "es" ? ["le da lo mismo", "conocida", "de confianza", "amiga"] : ["indifferent", "knows him", "trusts him", "friend"];
    const cards = [0, 1, 2, 3].map((t) => of(lang, t).card), tail = cards.map((c) => c.filter((l) => l.startsWith(kino)));
    assert.deepEqual(cards.map((c) => c.filter((l) => !l.startsWith(kino))), [
      [first, mourning, walking, near],
      [name, mourning, job, home, walking, near],
      [name, lost, widow, address, walking, near],
      [name, lost, widow, address, walking, near],
    ]);
    assert.deepEqual(tail, words.map((w) => [kino + w]));
    for (const t of [0, 1]) assert.ok(!(of(lang, t).facts + of(lang, t).card.join("|")).includes("Julián"));
    assert.ok(!of(lang, 2).facts.includes("Julián"), "whom they lost is told to a friend");
    assert.equal(of(lang, 3).facts, of(lang, null).facts);
  }
});

test("a partner who is only hurt is not named either", async () => {
  const m = await memoryWith("talked");
  m.note(person.id, "hit", ZONE.name, julian.id);
  for (const trust of [0, 1]) {
    const { card, facts } = full("es", { who: paired, people: [julian], memory: m, trust });
    assert.doesNotMatch(facts + card.join("|"), /Julián/);
  }
});

const onDay = { ...clockAt(16, 20, "afternoon", "de la tarde", "in the afternoon"), ms: yearDayOf(person.id) * DAY + DAY / 2 };
const memoryAt = async (ms, ...by) => { const m = await memoryWith(); m.clock.t = ms; for (const who of by) m.note(person.id, "hit", ZONE.name, who); return m; };

test("a robbery is not told on a stranger's card", () => {
  for (const [lang, line] of [["es", "Le robaron, anda sin un peso"], ["en", "Got robbed, not a peso left"]]) {
    assert.ok(!full(lang, { broke: true, trust: 0 }).card.includes(line));
    assert.ok(full(lang, { broke: true, trust: 1 }).card.includes(line));
  }
});

test("the mood is that of the second line, or none", async () => {
  let twin = 0;
  while (twin === person.id || yearDayOf(twin) !== yearDayOf(person.id)) twin++;
  const who = { ...paired, spouse: twin }, people = [{ ...julian, id: twin }];
  for (const [by, over, lines] of [
    [[], {}, [[null], ["happy", "¡Hoy cumple 35 años!"], ["happy", "¡Hoy cumple 35 años!"]]],
    [["kino"], {}, [["angry", "Brava con Kino"], ["happy", "¡Hoy cumple 35 años!"], ["happy", "¡Hoy cumple 35 años!"]]],
    [[], { who, people }, [[null], ["happy", "¡Hoy cumplen años los dos!"], ["happy", "¡Hoy cumplen años los dos!"]]],
  ]) {
    const memory = await memoryAt(onDay.ms, ...by);
    for (const [i, trust] of [0, 1, 3].entries()) {
      const { card, mood } = full("es", { now: onDay, memory, trust, ...over });
      assert.equal(mood, lines[i][0], `${trust}: ${card.join(" | ")}`);
      if (lines[i][1]) assert.equal(card[1], lines[i][1]);
    }
  }
  const memory = await memoryWith("talked");
  memory.note(person.id, "neighbour_drowned", ZONE.name, julian.id);
  for (const trust of [0, 1, 2, 3]) assert.equal(full("es", { who: paired, people: [julian], memory, trust }).mood, "sad");
  assert.equal(full("es", { memory: await memoryWith(), trust: 0, broke: true }).mood, null);
});

test("an errand that speaks of the partner is left out until trusted", () => {
  for (const [lang, errands, seen] of [
    ["es", ["Va para el cumpleaños de Julián", "Paseando con su esposa", "Almorzando con la pareja"], "caminando"],
    ["en", ["Off to Julián's birthday", "Walking with her husband", "Lunch with a partner"], "walking"],
  ]) {
    for (const errand of errands) {
      const of = (trust) => full(lang, { who: paired, people: [julian], memory: undefined, doing: "walking", stage: both(errand, errand), trust });
      for (const trust of [0, 1]) {
        const { card, facts } = of(trust);
        assert.ok(!(facts + card.join("|")).includes(errand), `${trust}: ${facts}`);
        assert.ok(facts.includes(seen) && card.some((l) => l.toLowerCase().startsWith(`${seen} · `)), card.join("|"));
      }
      assert.ok(of(2).facts.includes(errand) && of(2).card.some((l) => l.startsWith(errand)), of(2).card.join("|"));
    }
  }
});
