// One description of each person (no DOM, no GL): the card the player reads and the facts an AI will read. Only facts,
// no instructions; what is not known is left out.
import { POSE } from "./citizens.mjs";
import { birthdayOf, birthdaysSince0, dateOf, daysTo, sayDate, yearDayOf, YEAR } from "./calendar.mjs";
import { t } from "./kit/text.mjs";
import { DAY } from "./memory.mjs";
import { moodOf, SCARED_MS } from "./moods.mjs";

export const DOING = ["walking", "waiting to cross", "crossing", "standing", "fighting Kino", "running away", "on the floor", "startled", "fighting", "unconscious", "going after Kino", "by their vehicle"];
const WALKING = 1, DODGING = 2, TUCKED = 3, HELD = 4; // p.move, private in citizens.mjs

/** What they are doing now, or null (in the water). `on`: whereIs().on, without which crossing looks like walking. */
export function doingOf(p, fight, on) {
  if (p.sink > 0) return null;
  if (p.pose === POSE.DOWN) return p.out > 0 ? "unconscious" : "on the floor";
  if (fight?.foe === p) return "fighting Kino";
  if (p.by === "brawl") return "fighting";
  if (p.by === "car") return "by their vehicle";
  if (p.after > 0) return "going after Kino";
  if (p.pose || p.move === HELD || p.move === DODGING || p.move === TUCKED) return "startled";
  if (p.scared > 0) return "running away";
  if (p.curb >= 0) return "waiting to cross";
  if (p.move !== WALKING) return "standing";
  return on === "crosswalk" || on === "street" ? "crossing" : "walking";
}

const CALM = new Set(["walking", "standing", "crossing", "waiting to cross"]);
const PRIDE_MS = 8 * DAY; // as long as beat_kino weighs in memory.mjs
const WHILE_MS = 2 * 60000; // two game hours
const FACTS_MAX = 1400, CARD_LINES = 7, LINE_MAX = 48;
// The article of a street by how its name starts; "la" for the rest (calle, carrera, avenida, diagonal, transversal).
const ARTICLES = [[/^Escaleras /, "las"], [/^(Callejón|Paseo) /, "el"]];
// Words a cut line must not end in.
const DANGLING = /(\s+(el|la|los|las|un|una|de|del|y|a|en|con|por|the|an|of|and|at|in|on|to))+$/i;

const list = (items, and) => items.length > 1 ? `${items.slice(0, -1).join(", ")} ${and} ${items.at(-1)}` : items[0];

// Per language; pairs are [feminine, masculine].
const WORDS = {
  es: {
    doing: { walking: "caminando", "waiting to cross": "esperando para cruzar", crossing: "cruzando la calle", standing: "de pie", "fighting Kino": "peleando con Kino", "running away": "huyendo", "on the floor": "en el piso", startled: ["sobresaltada", "sobresaltado"],
      fighting: (rival) => `peleando con ${rival}`, unconscious: "inconsciente", "going after Kino": "persiguiendo a Kino", "by their vehicle": "junto a su vehículo" },
    dir: { north: "al norte", south: "al sur", east: "al oriente", west: "al occidente", "north-east": "al nororiente", "north-west": "al noroccidente", "south-east": "al suroriente", "south-west": "al suroccidente" },
    side: { north: "el norte", south: "el sur", east: "el oriente", west: "el occidente", "north-east": "el nororiente", "north-west": "el noroccidente", "south-east": "el suroriente", "south-west": "el suroccidente", centre: "el centro" },
    on: { grass: "en el pasto", sidewalk: "en el andén", crosswalk: "en el paso peatonal", street: "en la calle", park: "en un parque", plaza: "en la plaza", path: "en un sendero", jetty: "en un muelle", bridge: "en el puente", alley: "en un callejón" },
    skin: { "very light": "muy blanca", light: "blanca", tan: "trigueña", brown: "morena", "dark brown": "morena oscura", black: "negra" },
    hair: { black: "negro", "dark brown": "castaño oscuro", brown: "castaño", blond: "rubio", red: "rojizo", grey: "canoso" },
    head: { short: "corto", long: "largo", curly: "crespo" },
    colour: { red: ["roja", "rojo"], orange: ["naranja", "naranja"], yellow: ["amarilla", "amarillo"], green: ["verde", "verde"], teal: ["verde azulada", "verde azulado"], blue: ["azul", "azul"], purple: ["morada", "morado"], pink: ["rosada", "rosado"], white: ["blanca", "blanco"],
      navy: ["azul oscura", "azul oscuro"], charcoal: ["gris oscura", "gris oscuro"], brown: ["café", "café"], khaki: ["caqui", "caqui"], wine: ["vinotinto", "vinotinto"], olive: ["verde oliva", "verde oliva"] },
    nerve: { shy: ["tímida", "tímido"], brave: ["valiente", "valiente"], stubborn: ["terca", "terco"] },
    feels: [["Le tiene rabia y miedo a Kino", "le tiene rabia"], ["Kino le cae muy mal", "le cae muy mal"], ["Desconfía de Kino", "desconfía"], ["Kino le da lo mismo", "le da lo mismo"], ["Kino le cae bien", "le cae bien"], ["Kino le cae muy bien", "le cae muy bien"], [["Está encariñada con Kino", "Está encariñado con Kino"], "lo quiere mucho"]],
    events: { bumped: ["Kino se tropezó con ella", "Kino se tropezó con él"], hit: "Kino le pegó", beat_kino: "Le ganó una pelea a Kino", lost_to_kino: "Perdió una pelea con Kino", ran_away: "Salió corriendo de Kino", run_over: ["La atropelló un carro", "Lo atropelló un carro"], saw_fight: "Vio a Kino peleando", saw_run_over: "Vio un atropello", neighbour_drowned: "Un vecino suyo se ahogó", talked: "Habló con Kino", robbed: "Kino le robó la plata que llevaba", apologised: "Kino le pidió perdón", took_bribe: "Le recibió plata a Kino", arrested: "Supo que a Kino lo agarraron", bribed: "Vio que un policía le recibió plata a Kino", car: "Kino le abolló el vehículo", stole_car: "Kino le robó el vehículo", wheel: ["Kino la atropelló con un carro", "Kino lo atropelló con un carro"], hospital: ["La atendieron de urgencias", "Lo atendieron de urgencias"], pried: "Kino le preguntó más de la cuenta" },
    times: (n) => `${n} veces`, at: "en",
    // days: game calendar days gone by.
    ago: (ms, days) => ms < WHILE_MS ? "hace un rato" : !days ? "hace unas horas" : days === 1 ? "ayer" : `hace ${days} días`,
    mood: {
      angry: (woman, by, at, blow) => !blow ? `Está ${woman ? "brava" : "bravo"} por la pelea con ${by || "Kino"}` : by ? `Le tiene rabia a ${by}, que le pegó${at}` : `Está ${woman ? "brava" : "bravo"} con Kino: Kino le pegó`,
      scared: (woman, by, at, blow) => !blow ? `Quedó ${woman ? "asustada" : "asustado"} por la pelea con ${by || "Kino"}` : by ? `Le tiene miedo a ${by}, que le pegó${at}` : "Le tiene miedo a Kino: Kino le pegó",
      sad: (woman, by) => `Está triste por la pelea con ${by || "Kino"}`,
      robbed: (woman, by, at, fear, blow) => {
        const did = blow ? "le pegó y le robó" : "le robó";
        return by ? `Le tiene ${fear ? "miedo" : "rabia"} a ${by}, que ${did}${at}` : `${fear ? "Le tiene miedo" : `Está ${woman ? "brava" : "bravo"}`} ${fear ? "a" : "con"} Kino: Kino ${did}`;
      },
      harm: (woman, fear, blow, what) => `${fear ? "Le tiene miedo a" : `Está ${woman ? "brava" : "bravo"} con`} Kino: Kino ${blow ? "le pegó y " : ""}${{ car: "le abolló el vehículo", stole_car: "le robó el vehículo", run_over: `${woman ? "la" : "lo"} atropelló con un carro` }[what]}`,
      spouse: (name, partner, woman, blow) => blow ? `Está triste: a ${name ? `${name}, su ${partner},` : "su pareja"} le pegaron` : `Está triste: ${name ? `${name}, su ${partner},` : "su pareja"} se metió en una pelea`,
      loss: () => "Está de luto",
      happy: () => "Está feliz", glad: (woman, name, partner) => `Está ${woman ? "contenta" : "contento"}: hoy cumple años ${name ? `su ${partner}, ${name}` : "su pareja"}`,
    },
    moodShort: { harm: (woman, fear, did) => `${fear ? "Con miedo" : woman ? "Brava" : "Bravo"}: ${did}`, glad: (woman, name) => `${woman ? "Contenta" : "Contento"}: hoy cumple años ${name || "su pareja"}`,
      angry: (woman, by) => `${woman ? "Brava" : "Bravo"} con ${by || "Kino"}`, scared: (woman, by) => `Le tiene miedo a ${by || "Kino"}`, sad: (woman, by) => `Triste por la pelea con ${by || "Kino"}`,
      spouse: (name, blow) => blow ? `Triste: a ${name || "su pareja"} le pegaron` : `Triste: ${name || "su pareja"} se metió en una pelea` },
    lost: (name, partner) => `Perdió a ${name ? `su ${partner}, ${name}` : "su pareja"}`, widowed: ["viuda", "viudo"], drowned: (name) => name ? `${name} se ahogó` : "Alguien del barrio se ahogó",
    stranger: "alguien del barrio", also: "También recuerda",
    sawRobbery: (who) => `Vio a Kino robar a ${who}`, broke: "Le robaron, anda sin un peso",
    theirs: { bumped: (by, woman) => `${cap(by)} se tropezó con ${woman ? "ella" : "él"}`, hit: (by) => `${cap(by)} le pegó`, beat_kino: (by) => `Le ganó una pelea a ${by}`, lost_to_kino: (by) => `Perdió una pelea con ${by}`, ran_away: (by) => `Salió corriendo de ${by}`, saw_fight: (by) => `Vio a ${by} peleando`, talked: (by) => `Habló con ${by}`, robbed: (by) => `${cap(by)} le robó la plata que llevaba` },
    partner: ["esposa", "esposo"],
    manner: { angry: (by) => `Cuando habla de ${by || "Kino"} se le nota la rabia`, scared: (by) => `Cuando habla de ${by || "Kino"} le tiembla la voz`, sad: () => "Habla bajito y sin muchas ganas", happy: () => "Habla con una sonrisa" },
    today: (day, date, time, part) => `Hoy es ${day} ${date}, ${time} ${part}`, birthdayNow: (age) => age ? `Hoy es su cumpleaños: cumple ${age} años` : "Hoy es su cumpleaños",
    birthdayOn: (date, days) => days === 1 ? "Cumple años mañana" : days <= 7 ? `Cumple años en ${days} días` : `Cumple años el ${date}`,
    turns: (age) => age ? `¡Hoy cumple ${age} años!` : "¡Hoy es su cumpleaños!",
    bothNow: (age) => `Hoy cumplen años los dos${age ? `: cumple ${age} años` : ""}`, bothTurn: "¡Hoy cumplen años los dos!", andToday: () => ", ¡y en su cumpleaños!",
    pet: (pet, coat) => `Tiene ${{ dog: ["una perra", "un perro"], cat: ["una gata", "un gato"] }[pet.kind][pet.sex === "f" ? 0 : 1]}${coat ? ` ${coat}` : ""}`, noPet: () => "No tiene mascota",
    years: (n) => `${n} años`,
    who: (name, age, woman) => `${name} es ${woman ? "una mujer" : "un hombre"}${age ? ` de ${age} años` : ""}`,
    look: (l, woman, colour) => {
      const parts = [];
      if (WORDS.es.skin[l.skin]) parts.push(`piel ${WORDS.es.skin[l.skin]}`);
      if (WORDS.es.hair[l.hair]) parts.push(`pelo ${[WORDS.es.head[l.head], WORDS.es.hair[l.hair]].filter(Boolean).join(" ")}`);
      const top = colour(l.top, 0), wear = [];
      if (l.outfit === "dress") { if (colour(l.top, 1)) wear.push(`vestido ${colour(l.top, 1)}`); }
      else {
        if (top) wear.push(`camiseta ${top}`);
        const [piece, masculine] = { pants: ["pantalón", 1], skirt: ["falda", 0], shorts: ["pantaloneta", 0] }[l.outfit] ?? [];
        if (piece && colour(l.bottom, masculine)) wear.push(`${piece} ${colour(l.bottom, masculine)}`);
      }
      if (l.head === "cap" && colour(l.cap, 0)) wear.push(`gorra ${colour(l.cap, 0)}`);
      return [parts.length && `Tiene ${parts.join(" y ")}`, wear.length && `Lleva ${list(wear, "y")}`];
    },
    lives: (name, stratum, visitor, text, plate) => `${visitor ? "De visita por aquí. " : ""}Vive en ${[plate && `${WORDS.es.the(plate)} ${plate}`, text].filter(Boolean).join(", ")}${plate || text ? ", en " : ""}${name}${stratum ? `, estrato ${stratum}` : ""}`,
    the: (street) => ARTICLES.find(([start]) => start.test(street))?.[1] ?? "la", onStreet: (street) => `en ${WORDS.es.the(street)} ${street}`, outskirts: "a las afueras",
    married: ["casada", "casado"], single: ["soltera", "soltero"], civil: (spouse, woman, married) => married ? `Está ${woman ? "casada" : "casado"}${spouse ? ` con ${spouse}` : ""}` : woman ? "Es soltera y vive sola" : "Es soltero y vive solo",
    favourites: ({ colour, animal, food }) => {
      const parts = [colour && ["color favorito", colour], animal && ["animal favorito", animal], food && ["comida favorita", food]].filter(Boolean);
      const said = parts.map(([what, v], i) => `${i ? "su" : "Su"} ${what}${i ? "," : " es"} ${v}`);
      return said.length > 1 ? `${said.slice(0, -1).join(", ")}, y ${said.at(-1)}` : said[0];
    },
    tastes: "Le gustan",
    here: (parts) => `Ahora está ${parts}`, there: (place) => `Está en ${place}`, thereShort: (place) => `En ${place}`, inSide: (s) => `en ${s} de la ciudad`, near: "Cerca", now: (doing) => `En este momento está ${doing}`,
    clock: (day, time, part) => `Es ${day}, ${time} ${part}`, noon: "del mediodía", midnight: "de la noche", never: "Nunca ha tratado con Kino", remembers: "De Kino recuerda", proud: ["Está orgullosa de haberle ganado a Kino", "Está orgulloso de haberle ganado a Kino"],
    job: "Oficio", family: "Familia", is: "Es", likes: "Le gusta", worry: "Le preocupa", wish: "Quisiera", story: "Tiene en la cabeza",
    form: { tu: "Tutea", usted: "Trata de usted" }, says: "Suele decir", pace: "Ritmo al hablar", knows: "Conoce a sus vecinos",
    liveShort: (name, visitor) => visitor ? `De visita; vive en ${name}` : `Vive en ${name}`, withKino: "Con Kino",
    unnamed: (woman, age) => `${woman ? "Mujer" : "Hombre"}${age ? ` de unos ${age} años` : ""}`, trusted: [["conocida", "conocido"], "de confianza", ["amiga", "amigo"]],
  },
  en: {
    doing: { walking: "walking", "waiting to cross": "waiting to cross", crossing: "crossing the street", standing: "standing", "fighting Kino": "fighting Kino", "running away": "running away", "on the floor": "on the floor", startled: "startled",
      fighting: (rival) => `fighting with ${rival}`, unconscious: "unconscious", "going after Kino": "going after Kino", "by their vehicle": ["by her vehicle", "by his vehicle"] },
    dir: { north: "north", south: "south", east: "east", west: "west", "north-east": "north-east", "north-west": "north-west", "south-east": "south-east", "south-west": "south-west" },
    side: { north: "the north", south: "the south", east: "the east", west: "the west", "north-east": "the north-east", "north-west": "the north-west", "south-east": "the south-east", "south-west": "the south-west", centre: "the centre" },
    on: { grass: "on the grass", sidewalk: "on the sidewalk", crosswalk: "on the crosswalk", street: "in the street", park: "in a park", plaza: "in the plaza", path: "on a path", jetty: "on a jetty", bridge: "on the bridge", alley: "in an alley" },
    skin: { "very light": "very light", light: "light", tan: "tan", brown: "brown", "dark brown": "dark brown", black: "black" },
    hair: { black: "black", "dark brown": "dark brown", brown: "brown", blond: "blond", red: "red", grey: "grey" },
    head: { short: "short", long: "long", curly: "curly" },
    colour: { red: "red", orange: "orange", yellow: "yellow", green: "green", teal: "teal", blue: "blue", purple: "purple", pink: "pink", white: "white", navy: "navy blue", charcoal: "charcoal", brown: "brown", khaki: "khaki", wine: "wine-red", olive: "olive" },
    nerve: { shy: "shy", brave: "brave", stubborn: "stubborn" },
    feels: [["Hates and fears Kino", "hates him"], ["Really dislikes Kino", "really dislikes him"], ["Is wary of Kino", "wary"], ["Does not care about Kino either way", "indifferent"], ["Likes Kino", "likes him"], ["Likes Kino a lot", "likes him a lot"], ["Is very fond of Kino", "very fond of him"]],
    events: { bumped: ["Kino bumped into her", "Kino bumped into him"], hit: ["Kino hit her", "Kino hit him"], beat_kino: ["She won a fight against Kino", "He won a fight against Kino"], lost_to_kino: ["She lost a fight to Kino", "He lost a fight to Kino"], ran_away: ["She ran away from Kino", "He ran away from Kino"], run_over: ["A car ran her over", "A car ran him over"], saw_fight: ["She saw Kino fighting", "He saw Kino fighting"], saw_run_over: ["She saw somebody get run over", "He saw somebody get run over"], neighbour_drowned: ["A neighbour of hers drowned", "A neighbour of his drowned"], talked: ["She talked with Kino", "He talked with Kino"], robbed: ["Kino robbed her of the money she had", "Kino robbed him of the money he had"], apologised: ["Kino apologised to her", "Kino apologised to him"], took_bribe: ["She took money from Kino", "He took money from Kino"], arrested: ["She heard Kino was caught", "He heard Kino was caught"], bribed: ["She saw an officer take money from Kino", "He saw an officer take money from Kino"], car: ["Kino dented her vehicle", "Kino dented his vehicle"], stole_car: ["Kino stole her vehicle", "Kino stole his vehicle"], wheel: ["Kino ran her over with a car", "Kino ran him over with a car"], hospital: ["She was treated as an emergency", "He was treated as an emergency"], pried: ["Kino asked her too many questions", "Kino asked him too many questions"] },
    times: (n) => `${n} times`, at: "in",
    ago: (ms, days) => ms < WHILE_MS ? "a while ago" : !days ? "a few hours ago" : days === 1 ? "yesterday" : `${days} days ago`,
    mood: {
      angry: (woman, by, at, blow) => `${woman ? "She" : "He"} is angry ${!blow ? `about the fight with ${by || "Kino"}` : by ? `at ${by}, who hit ${woman ? "her" : "him"}${at}` : `at Kino: Kino hit ${woman ? "her" : "him"}`}`,
      scared: (woman, by, at, blow) => `${woman ? "She" : "He"} is ${!blow ? `frightened after the fight with ${by || "Kino"}` : by ? `afraid of ${by}, who hit ${woman ? "her" : "him"}${at}` : `afraid of Kino: Kino hit ${woman ? "her" : "him"}`}`,
      sad: (woman, by) => `${woman ? "She" : "He"} is sad about the fight with ${by || "Kino"}`,
      robbed: (woman, by, at, fear, blow) => {
        const them = woman ? "her" : "him", did = blow ? `hit ${them} and robbed ${them}` : `robbed ${them}`;
        return `${woman ? "She" : "He"} is ${fear ? "afraid of" : "angry at"} ${by ? `${by}, who ${did}${at}` : `Kino: Kino ${did}`}`;
      },
      harm: (woman, fear, blow, what) => `${woman ? "She" : "He"} is ${fear ? "afraid of" : "angry at"} Kino: Kino ${blow ? `hit ${woman ? "her" : "him"} and ` : ""}${what === "run_over" ? `ran ${woman ? "her" : "him"} over with a car` : `${what === "car" ? "dented" : "stole"} ${woman ? "her" : "his"} vehicle`}`,
      spouse: (name, partner, woman, blow) => `${woman ? "She" : "He"} is sad: ${name ? `${name}, ${woman ? "her" : "his"} ${partner},` : `${woman ? "her" : "his"} partner`} ${blow ? "was hit" : "got into a fight"}`,
      loss: (woman) => `${woman ? "She" : "He"} is in mourning`,
      happy: (woman) => `${woman ? "She" : "He"} is happy`, glad: (woman, name, partner) => `${woman ? "She" : "He"} is glad: it is ${woman ? "her" : "his"} ${name ? `${partner} ${name}` : "partner"}'s birthday`,
    },
    moodShort: { harm: (woman, fear, did) => `${fear ? "Afraid" : "Angry"}: ${did}`, glad: (woman, name) => `Glad: it is ${name ? `${name}'s` : "their partner's"} birthday`, angry: (woman, by) => `Angry at ${by || "Kino"}`, scared: (woman, by) => `Afraid of ${by || "Kino"}`, sad: (woman, by) => `Sad after the fight with ${by || "Kino"}`,
      spouse: (name, blow) => `Sad: ${name || "their partner"} ${blow ? "was hit" : "got into a fight"}` },
    lost: (name, partner, woman) => `${woman ? "She" : "He"} lost ${woman ? "her" : "his"} ${name ? `${partner}, ${name}` : "partner"}`, widowed: ["widowed", "widowed"], drowned: (name) => name ? `${name} drowned` : "A neighbour drowned",
    stranger: "another neighbour", also: "Also remembers",
    sawRobbery: (who, woman) => `${woman ? "She" : "He"} saw Kino rob ${who}`, broke: "Got robbed, not a peso left",
    theirs: { bumped: (by, woman) => `${cap(by)} bumped into ${woman ? "her" : "him"}`, hit: (by, woman) => `${cap(by)} hit ${woman ? "her" : "him"}`, beat_kino: (by, woman) => `${woman ? "She" : "He"} won a fight against ${by}`, lost_to_kino: (by, woman) => `${woman ? "She" : "He"} lost a fight to ${by}`, ran_away: (by, woman) => `${woman ? "She" : "He"} ran away from ${by}`, saw_fight: (by, woman) => `${woman ? "She" : "He"} saw ${by} fighting`, talked: (by, woman) => `${woman ? "She" : "He"} talked with ${by}`, robbed: (by, woman) => `${cap(by)} robbed ${woman ? "her" : "him"} of the money ${woman ? "she" : "he"} had` },
    partner: ["wife", "husband"],
    manner: { angry: (by) => `Anger shows when talking about ${by || "Kino"}`, scared: (by) => `The voice shakes when talking about ${by || "Kino"}`, sad: () => "Speaks softly, without much spirit", happy: () => "Speaks with a smile" },
    today: (day, date, time, part) => `Today is ${day} ${date}, ${time} ${part}`, birthdayNow: (age, woman) => `Today is ${woman ? "her" : "his"} birthday${age ? `: ${woman ? "she" : "he"} turns ${age}` : ""}`,
    birthdayOn: (date, days) => days === 1 ? "Birthday tomorrow" : days <= 7 ? `Birthday in ${days} days` : `Birthday on ${date}`,
    turns: (age) => age ? `Turns ${age} today!` : "Birthday today!",
    bothNow: (age, woman) => `They both have a birthday today${age ? `: ${woman ? "she" : "he"} turns ${age}` : ""}`, bothTurn: "Both have a birthday today!", andToday: (woman) => `, and on ${woman ? "her" : "his"} birthday!`,
    pet: (pet, coat, woman) => { const words = `${coat ? `${coat} ` : ""}${pet.kind}`; return `${woman ? "She" : "He"} has ${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`; }, noPet: (woman) => `${woman ? "She" : "He"} has no pet`,
    years: (n) => `${n}`,
    who: (name, age, woman) => `${name} is a ${woman ? "woman" : "man"}${age ? `, ${age} years old` : ""}`,
    look: (l, woman, colour) => {
      const W = WORDS.en, parts = [], she = woman ? "She" : "He", a = (s) => `${/^[aeiou]/.test(s) ? "an" : "a"} ${s}`;
      if (W.skin[l.skin]) parts.push(`${W.skin[l.skin]} skin`);
      if (W.hair[l.hair]) parts.push(`${[W.head[l.head], W.hair[l.hair]].filter(Boolean).join(" ")} hair`);
      const top = colour(l.top), bottom = colour(l.bottom), wear = [];
      if (l.outfit === "dress") { if (top) wear.push(a(`${top} dress`)); }
      else {
        if (top) wear.push(a(`${top} top`));
        const piece = { pants: "trousers", skirt: "skirt", shorts: "shorts" }[l.outfit];
        if (piece && bottom) wear.push(piece === "skirt" ? a(`${bottom} skirt`) : `${bottom} ${piece}`);
      }
      if (l.head === "cap" && colour(l.cap)) wear.push(a(`${colour(l.cap)} cap`));
      return [parts.length && `${she} has ${parts.join(" and ")}`, wear.length && `${she} wears ${list(wear, "and")}`];
    },
    lives: (name, stratum, visitor, text, plate) => `${visitor ? "Visiting here. " : ""}Lives ${plate ? "at" : "in"} ${[plate, text].filter(Boolean).join(", ")}${plate || text ? ", in " : ""}${name}${stratum ? `, stratum ${stratum}` : ""}`,
    onStreet: (street) => `on ${street}`, outskirts: "on the outskirts",
    married: ["married", "married"], single: ["single", "single"], civil: (spouse, woman, married) => `${woman ? "She" : "He"} is ${married ? `married${spouse ? ` to ${spouse}` : ""}` : "single and lives alone"}`,
    favourites: ({ colour, animal, food }, woman) => {
      const her = woman ? "her" : "his";
      const parts = [colour && `${her} favourite colour is ${colour}`, animal && `${her} favourite animal is ${animal}`, food && `${her} favourite food is ${food}`].filter(Boolean);
      return parts.length && cap(list(parts, "and"));
    },
    tastes: "Likes",
    here: (parts, woman) => `Right now ${woman ? "she" : "he"} is ${parts}`, there: (place, woman) => `${woman ? "She" : "He"} is at ${place}`, thereShort: (place) => `At ${place}`, inSide: (s) => `in ${s} of the city`, near: "Nearby", now: (doing, woman) => `At this moment ${woman ? "she" : "he"} is ${doing}`,
    clock: (day, time, part) => `It is ${day}, ${time} ${part}`, noon: "at midday", midnight: "at midnight", never: "Has never had anything to do with Kino", remembers: "Remembers about Kino", proud: ["She is proud of having beaten Kino", "He is proud of having beaten Kino"],
    job: "Job", family: "Family", is: "Character", likes: "Likes", worry: "Worried about", wish: "Wishes", story: "On their mind",
    form: { tu: "Speaks informally", usted: "Speaks formally" }, says: "Often says", pace: "Pace of speech", knows: "Knows the neighbours",
    liveShort: (name, visitor) => visitor ? `Visiting; lives in ${name}` : `Lives in ${name}`, withKino: "With Kino",
    unnamed: (woman, age) => `${woman ? "Woman" : "Man"}${age ? `, about ${age}` : ""}`, trusted: ["knows him", "trusts him", "friend"],
  },
};

const cap = (s) => s[0].toUpperCase() + s.slice(1);
// A line too long loses its last "·" items whole; a single one is cut between words.
function short(s, max = LINE_MAX) {
  if (s.length <= max) return s;
  const items = s.split(" · ");
  while (items.length > 1) {
    items.pop();
    if (items.join(" · ").length <= max) return items.join(" · ");
  }
  return `${items[0].slice(0, max).replace(/\s+\S*$/, "").replace(DANGLING, "")}…`;
}

/**
 * person: from citizens.mjs; who: what whoIs() of identity.mjs gives; look: LOOKS[person.look]; where: whereIs(); doing: doingOf(); rival: the id of whom they are "fighting";
 * stage: what they are at that hour, { es, en }, as sayStage() of routines.mjs, or null: said while nothing else is going on;
 * memory: from createMemory(); people: whoIs of their neighbours; dead: their spouse drowned; broke: robbed and not home yet; now: the clock of clock.mjs, or null.
 * trust: how well they know Kino, as trustOf() of trust.mjs, or null: everything; named: the card names them all the same. Returns { card: [lines], facts, mood }:
 * mood: that of the card's second line, when that line is one of a mood, or null.
 */
export function describe(person, { who, look, where, doing, stage = null, rival, memory, people, now, dead = false, broke = false, trust = null, named = false }, lang) {
  const W = WORDS[t({ es: "es", en: "en" }, lang)];
  // A text of who or where, in this language, on one line and without its full stop; "" when there is none.
  const say = (v) => String((typeof v === "object" && v ? t(v, lang) : v) ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, "");
  const fullName = (p) => [say(p.first), say(p.last)].filter(Boolean).join(" ");
  const name = who ? fullName(who) : "";
  if (!name) return { card: [], facts: "" };
  const tr = trust ?? 3; // a friend is told everything
  const woman = who.sex === "f", g = (v) => Array.isArray(v) ? v[woman ? 0 : 1] : v;
  // The calendar needs the clock: their age goes up on each birthday since day 0.
  const ms = now?.ms, dated = Number.isFinite(ms);
  const age = who.age && dated ? who.age + birthdaysSince0(person.id, ms) : who.age;
  const born = dated && birthdayOf(person.id), left = born && daysTo(born, ms), birthday = left === 0;
  const colour = (key, i) => { const c = W.colour[key]; return Array.isArray(c) ? c[i] : c; };
  const zone = say(where?.zone?.name), home = say(who.lives?.name);
  const near = (where?.near ?? []).slice(0, 3).map((n) => ({ kind: n.kind, name: say(n.name), metres: n.metres, dir: W.dir[n.dir] })).filter((n) => n.name);
  const there = near.find((n) => n.metres === 0), around = near.filter((n) => n.metres !== 0); // at two at once: the first
  // What Kino did, and what others did: somebody's first name when they are at hand.
  const aboutKino = (e) => e.by === "kino" || e.what === "saw_robbery"; // by: there, who was robbed
  const all = memory?.of(person.id) ?? [], events = all.filter(aboutKino), feels = memory?.feels(person.id) ?? 0;
  const nameOf = (id) => (tr < 2 && id === who.spouse ? "" : say((people ?? []).find((n) => n.id === id)?.first)) || W.stranger;
  const doingNow = doing === "fighting" ? W.doing.fighting(nameOf(rival)) : g(W.doing[doing]);

  const address = who.lives?.address, plate = say(address?.plate), house = say(address?.text);
  const street = say(where?.street), outskirts = where?.zone?.outskirts && (say(where.zone.where) || W.outskirts);
  const spouse = who.spouse != null && (people ?? []).find((n) => n.id === who.spouse);
  const civil = who.civil === "married" || who.civil === "single" ? who.civil : null;
  // Widowed once they know their partner drowned: nothing that is said after may suppose otherwise.
  const lost = who.spouse != null && (all.find((e) => e.what === "neighbour_drowned" && e.by === who.spouse) || (dead && {})); // dead: known even when forgotten
  const partnerName = spouse ? say(spouse.first) : "", partnerWord = spouse && W.partner[spouse.sex === "f" ? 0 : 1];
  const toldName = tr < 2 ? "" : partnerName; // the partner's name, where it is shown: partnerName still filters what supposes them alive
  const gone = lost && [W.lost(partnerName, partnerWord, woman), say(lost.where) && `${W.at} ${say(lost.where)}`].filter(Boolean).join(partnerName ? ", " : " ");
  const ofPartner = (text) => /espos[oa]|pareja|husband|wife|partner/i.test(text) || (partnerName && text.includes(partnerName));
  const supposes = (text) => lost && ofPartner(text);
  const said = CALM.has(doing) ? say(stage) : "", errand = tr < 2 && ofPartner(said) ? "" : said;
  const own = (v) => { const text = say(v); return supposes(text) ? "" : text; };
  const kin = say(who.family).split("; ").filter((part) => !supposes(part)).join("; "); // the children and the pet stay
  const tastes = who.favourites ?? {}, favourites = { colour: say(tastes.colour), animal: say(tastes.animal), food: say(tastes.food) };
  const favoured = [favourites.colour, favourites.animal, favourites.food].filter(Boolean);

  const here = [zone && `${W.at} ${zone}`, street && W.onStreet(street), outskirts || (W.side[where?.side] && W.inSide(W.side[where.side])), there?.kind !== where?.on && W.on[where?.on]].filter(Boolean).join(", ");
  const recall = (e) => {
    const days = Math.floor((e.at + e.ago) / DAY) - Math.floor(e.at / DAY);
    const extra = [e.n > 1 && e.what !== "neighbour_drowned" && W.times(e.n), say(e.where) && `${W.at} ${say(e.where)}`, W.ago(e.ago, days)].filter(Boolean).join(", ");
    const told = e.what === "saw_robbery" ? W.sawRobbery(nameOf(e.by), woman) : e.by === "kino" || e.by === null ? g(W.events[e.wheel ? "wheel" : e.what]) : e.what === "neighbour_drowned" ? W.drowned(nameOf(e.by) === W.stranger ? "" : nameOf(e.by)) : W.theirs[e.what]?.(nameOf(e.by), woman);
    return told && `${told} (${extra})`;
  };
  const remembered = events.map(recall), others = all.filter((e) => !aboutKino(e) && e !== lost).map(recall).filter(Boolean);
  // How they are: the partner's sex gives the word for them; the first mood is the one that shows.
  const moods = memory ? moodOf(person.id, { memory, spouse: who.spouse, flees: who.nerve === "shy", ms: dated ? ms : undefined }) : [];
  const whom = (m) => m.by === "kino" ? "" : nameOf(m.by); // "" is Kino
  const top = moods[0], sore = moods.some((m) => m.by === "kino" && (m.kind === "angry" || m.kind === "scared")); // then Kino is not said to be liked
  const upset = moods.some((m) => m.kind === "angry" || m.kind === "scared");
  const spouseDay = moods.some((m) => m.cause === "birthday" && m.by !== person.id), both = birthday && spouseDay;
  const joyless = upset || moods.some((m) => m.cause === "loss"); // no joy is said beside these
  // A blow or a theft on a birthday of theirs is told as such, once.
  const onBirthday = moods.find((m) => (m.kind === "angry" || m.kind === "scared") && memory.records(person.id).some((e) =>
    (e.what === "hit" || e.what === "robbed") && e.by === m.by && memory.age(e) < SCARED_MS && Math.floor(e.at / DAY) % YEAR === yearDayOf(person.id)));
  const feeling = (m) => {
    if (m.cause === "birthday") return m.by === person.id ? !joyless && W.mood.happy(woman) : !upset && !both && W.mood.glad(woman, toldName, partnerWord);
    const text = told(m);
    return m === onBirthday ? `${text}${W.andToday(woman)}` : text;
  };
  const harm = (m) => ["run_over", "stole_car", "car"].find((what) => m[what]);
  const told = (m) => m.cause === "loss" ? W.mood.loss(woman) : m.cause === "spouse" ? W.mood.spouse(toldName, partnerWord, woman, m.blow)
    : harm(m) ? W.mood.harm(woman, m.kind === "scared", m.blow, harm(m))
    : m.robbed ? W.mood.robbed(woman, whom(m), say(m.where) && ` ${W.at} ${say(m.where)}`, m.kind === "scared", m.blow)
    : W.mood[m.kind](woman, whom(m), say(m.where) && ` ${W.at} ${say(m.where)}`, m.blow);
  const liked = sore && feels >= 0;
  const pet = who.pet, petLine = pet === null ? W.noPet(woman)
    : (pet?.kind === "dog" || pet?.kind === "cat") && [W.pet(pet, say(pet.coat), woman), say(pet.name)].filter(Boolean).join(": ");
  const words = (who.speech?.words ?? []).map(say).filter(Boolean).map((w) => `«${w}»`);
  const labelled = (label, v) => v && `${label}: ${v}`;
  const known = (people ?? []).filter((n) => n !== spouse && !all.some((e) => e.what === "neighbour_drowned" && e.by === n.id)).slice(0, 5).map(fullName).filter(Boolean);

  const time = now && `${Math.floor(now.minuteOfDay / 60) % 12 || 12}:${String(now.minuteOfDay % 60).padStart(2, "0")}`;
  const part = now && (now.minuteOfDay === 0 ? W.midnight : Math.floor(now.minuteOfDay / 60) === 12 ? W.noon : now.partName(lang));
  // Most needed first: a sentence that would go over the limit is left out.
  let facts = "";
  for (const sentence of [
    W.who(name, age, woman),
    ...W.look(look ?? {}, woman, colour),
    tr >= 1 && labelled(W.job, say(who.job?.title)),
    labelled(W.is, [...(who.traits ?? []).map(say), g(W.nerve[who.nerve])].filter(Boolean).join(", ")),
    lost ? tr >= 3 && gone : tr >= 2 && civil && W.civil(spouse ? fullName(spouse) : "", woman, civil === "married"),
    home && (tr >= 2 ? W.lives(home, who.lives.stratum, who.visitor, house, plate) : W.lives(home, undefined, who.visitor)),
    tr >= 2 && labelled(W.family, kin),
    tr >= 1 && petLine,
    now && (dated ? W.today(now.weekdayName(lang), sayDate(dateOf(ms), lang), time, part) : W.clock(now.weekdayName(lang), time, part)),
    born && (tr >= 1 || birthday) && (both ? W.bothNow(age, woman) : birthday ? W.birthdayNow(age, woman) : W.birthdayOn(sayDate(born, lang), left)),
    here && W.here(here, woman),
    there && W.there(there.name, woman),
    around.length && labelled(W.near, around.map((n) => [n.name, n.metres != null && `(${[`${n.metres} m`, n.dir].filter(Boolean).join(" ")})`].filter(Boolean).join(" ")).join(", ")),
    doingNow && W.now(doingNow, woman),
    errand,
    ...moods.map(feeling),
    memory?.complete && !events.length && !feels && W.never, // not beside a feeling about him
    labelled(W.remembers, remembered.slice(0, 4).join("; ")),
    tr >= 2 && labelled(W.also, others.slice(0, 3).join("; ")),
    (events.length || feels !== 0) && !liked && g(W.feels[feels + 3][0]),
    feels >= 0 && events.some((e) => e.what === "beat_kino" && e.ago < PRIDE_MS) && g(W.proud),
    tr >= 3 && labelled(W.story, own(who.story)),
    tr >= 3 && labelled(W.worry, own(who.worry)),
    tr >= 3 && labelled(W.wish, own(who.wish)),
    W.form[who.speech?.form],
    labelled(W.says, words.join(", ")),
    labelled(W.pace, say(who.speech?.pace)),
    top && !(top.kind === "happy" && spouseDay && !birthday) && W.manner[top.kind](top.cause === "fight" ? whom(top) : ""),
    favoured.length && W.favourites(favourites, woman),
    tr >= 1 && labelled(W.likes, own(who.likes)),
    say(where?.zone?.about),
    tr >= 1 && labelled(W.knows, known.join(", ")),
  ]) {
    if (!sentence) continue;
    const next = `${facts}${facts ? " " : ""}${sentence}${/[.?!…]$/.test(sentence) ? "" : "."}`;
    if (next.length <= FACTS_MAX) facts = next;
  }

  const nearest = there ?? near[0];
  const lives = home && W.liveShort(home, who.visitor), addressed = lives && plate && `${lives} · ${plate}`;
  const time_ = now?.text(lang), line = (...parts) => parts.filter(Boolean).join(" · "), fits = (text) => text.length <= LINE_MAX;
  const seen = tr >= 1 ? errand : ""; // a stranger shows only what is seen
  const at = seen ? (fits(seen) ? seen : seen.replace(/,[^,]*$/, "")) : line(doingNow, zone), timed = [seen && line(at, zone, time_), line(at, time_)].find((text) => text && fits(text)) ?? at;
  // The mood that shows: a birthday of their own has its line, and leaves the mood's to fear, anger or grief.
  const shown = moods.find((m) => !(m.cause === "birthday" && (m.by === person.id || both)));
  const mourning = lost && moods.some((m) => m.cause === "loss");
  const moodLine = mourning ? (tr < 2 ? W.mood.loss(woman) : W.lost(partnerName, partnerWord, woman))
    : !shown ? "" : shown.cause === "birthday" ? W.moodShort.glad(woman, toldName)
    : shown.cause === "spouse" ? W.moodShort.spouse(toldName, shown.blow)
    : shown.run_over || shown.stole_car ? W.moodShort.harm(woman, shown.kind === "scared", g(W.events[shown.run_over ? "wheel" : "stole_car"])) : W.moodShort[shown.kind](woman, whom(shown));
  const birthdayLine = tr >= 1 && (both ? W.bothTurn : birthday && W.turns(age));
  const card = [
    tr < 1 && !named ? W.unnamed(woman, age && Math.round(age / 10) * 10) : age ? `${name}, ${W.years(age)}` : name,
    birthdayLine,
    moodLine,
    tr >= 1 && broke && W.broke,
    [tr >= 1 && say(who.job?.title), tr >= 2 && (lost ? g(W.widowed) : civil && g(W[civil]))].filter(Boolean).join(" · "),
    tr >= 1 && (tr >= 2 && addressed && addressed.length <= LINE_MAX ? addressed : lives),
    timed,
    nearest && (nearest === there ? W.thereShort(there.name) : `${W.near}: ${nearest.name}${nearest.metres != null ? ` (${nearest.metres} m)` : ""}`),
    (events.length || feels !== 0) && !sore && `${W.withKino}: ${trust > 0 && feels >= 0 ? g(W.trusted[trust - 1]) : g(W.feels[feels + 3][1])}`,
    tr >= 2 && (favoured.length ? `${W.tastes}: ${favoured.join(" · ")}` : labelled(W.likes, own(who.likes))),
  ].filter(Boolean).slice(0, CARD_LINES).map((line) => short(cap(line), seen && line === timed ? 2 * LINE_MAX : LINE_MAX)); // the activity goes on in a second line (card.mjs)

  const mood = birthdayLine ? "happy" : !moodLine ? null : mourning ? "sad" : shown.kind;
  return { card, facts, mood };
}
