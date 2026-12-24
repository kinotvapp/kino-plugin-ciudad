// How a talk goes on, as a person would: from what is being talked of (FOLLOWS) and from the words just said (leads()) to what may be asked next, and what
// need not be asked because they have just told it (tells()). Keys are those of TOPICS in talk-data.mjs. No DOM, no state.
const set = (keys) => new Set(keys.split(" ")), WORK = "job study seeking retired homemaker", CASH = "low money oddjobs", CALM = set(`errand visit barrio trait like ${WORK}`);

/** By topic, those that follow from it. What Kino did to them leads to everyday things (CALM). */
export const FOLLOWS = Object.fromEntries(Object.entries({
  story: "worry trait neighbour gossip wish family grand like", worry: `wish family grown ${CASH} hobby spouse`, wish: `${WORK} ${CASH} worry hobby payday`, like: "hobby food trait film cinema",
  trait: `like birthday ${WORK} hobby family wish`, spouse: "children grown grand family home like film", alone: "pet nopet family grown grand hobby neighbour tv home", children: "spouse family grown home worry wish",
  grown: "grand family children spouse", grand: "family grown story hobby", family: "children grown grand spouse alone birthday visit home", pet: "animal home hobby children", nopet: "animal alone home",
  job: `payday ${CASH} like hobby wish errand`, study: "wish hobby like errand prices", seeking: `${CASH} wish worry prices family`, retired: "hobby grand grown family tv story",
  homemaker: "children family food hobby spouse prices", errand: `visit hobby time like barrio ${WORK}`, visit: "barrio home tenants errand prices neighbour food", home: "barrio neighbour spouse alone children grown grand pet nopet tenants",
  tenants: `${CASH} home neighbour`, barrio: "neighbour home gossip visit prices pet nopet", neighbour: "gossip barrio home family trait", gossip: "neighbour barrio story worry",
  robbed: `prices ${CASH} payday barrio`, stole_car: `prices errand ${WORK}`, car: `prices errand ${WORK}`, spouse_by_kino: "spouse family trait", spouse_hurt: "spouse family worry", fought: "neighbour trait worry",
  loss: "family children grown grand pet", drowned: "neighbour barrio worry", others_fight: "barrio neighbour gossip", saw_fight: "barrio neighbour trait", saw_robbery: "barrio prices neighbour",
  saw_accident: "barrio errand worry", arrested: "barrio gossip trait", bribed: "barrio gossip prices", accident: "family worry errand",
  cheer: "hobby like time errand", payday: `prices wish food film ${WORK}`, low: `prices wish worry payday home tenants ${WORK}`, money: `prices wish payday home tenants film ${WORK}`, oddjobs: "prices wish worry home tenants family",
  broke: "worry prices payday", prices: `${CASH} payday food barrio visit`, film: "cinema tv hobby like spouse", cinema: "film tv hobby", food: "hunger prices hobby family like", hunger: "food prices errand time",
  animal: "pet nopet colour like", colour: "like animal hobby", hobby: `film cinema tv like wish time ${WORK}`, tv: "film cinema hobby food", birthday_today: "food wish family like", birthday_mate: "spouse food family",
  birthday: "family children grown grand like food wish time", time: `errand hunger rain birthday ${WORK}`, rain: "time errand barrio visit",
}).map(([key, next]) => [key, set(next)]));
/** @returns {Set<string>} */
export const followsOf = (key) => (key ? FOLLOWS[key] ?? CALM : new Set());

/** What is not asked out of the blue: only when it follows from something, or when there is nothing else. */
export const LATER = set(`spouse alone children grown grand tenants worry wish broke ${CASH}`);

const w = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, "iu"); // whole words
const CUES = [
  [w("perr[oa]s?(?! calient)|gat[oa]s?|mascotas?"), "pet nopet animal"], [w("plata|pesos|car(?:o|os|ísim[oa]s?)|(?:muy|más) cara|barat[oa]s?|pag(?:a|an|ar|o|aron)|sueldo|arriendo|cuesta|cuentas|rebaja|ahorr\\p{L}+"), `${CASH} prices payday`],
  [w("barrio|cuadras?|esquina"), "barrio neighbour gossip"], [w("vecin[oa]s?|gente"), "neighbour gossip barrio"], [w("trabaj\\p{L}+|turno|jefe|jefa|oficio|clases?|estudi\\p{L}+|vacaciones"), `${WORK} payday`],
  [w("com(?:er|ida|ería)|hambre|barriga|almuerz\\p{L}*|almorz\\p{L}+|desayun\\p{L}*|cocin\\p{L}+|pan|tinto|chocolate|sopa|postre|queso|torta"), "food hunger"],
  [w("cines?|películas?|crispetas"), "film cinema tv"], [w("tele|televisi\\p{L}+|televisor|novelas?|partidos?|control remoto"), "tv film cinema"], [w("lluev\\p{L}+|llov\\p{L}+|lluvia|paraguas|aguacero|nubes?|frío"), "rain"],
  [w("niñ[oa]s?|hij[oa]s?"), "children grown family"], [w("niet[oa]s?"), "grand"], [w("espos[oa]|marido|parej[ao]|casad[oa]s?|novi[oa]s?"), "spouse"], [w("familia|mamá|papá|herman[oa]s?|abuel[oa]s?|prim[oa]s?|tí[oa]s?"), "family grand"],
  [w("mi casa|la casa|apartamento|pieza|inquilin[oa]s?"), "home alone"], [w("descans\\p{L}+|domingos?|fin de semana|música|bail\\p{L}+|cant\\p{L}+|guitarra|fútbol|cicla|libros?|leer"), "hobby like"],
  [w("sueño con|sueñas|mi sueño|soñ(?:ar|ando|é)|ojalá|algún día"), "wish"], [w("preocup\\p{L}+|miedo|angustia"), "worry"], [w("cumpleaños|fiesta"), "birthday birthday_mate"], [w("reloj|la hora|temprano"), "time errand"],
].map(([word, keys]) => [word, set(keys)]);
/** The topics that the words of a line lead to. text: in Spanish, as it is said. */
export function leads(text) {
  const out = new Set();
  for (const [word, keys] of CUES) if (word.test(text)) for (const key of keys) out.add(key);
  return out;
}

const NAMED = [[/\{pet\b/, "pet"], [/\{spouse\b/, "spouse"], [/\{(?:child|kids)\b/, "children"], [/\{in_barrio\b/i, "home"]]; // by the slot of the line
const OWN = [ // what is theirs, in whatever line: of others they say "su"
  [w("mi (?:perr|gat)[oa]|pasear (?:a |al )?(?:mi )?perr[oa](?! calient)"), "pet"], [w("mi (?:espos[oa]|marido|mujer|novi[oa])"), "spouse alone"], [w("mis? hij[oa]s?"), "children grown"], [w("mis? niet[oa]s?"), "grand"], [w("viv(?:o|imos) (?:en|por|cerca)"), "home"]];
const DOING = [[w("perr[oa](?! calient)|gat[oa]"), "pet"], [w("trabaj(?:ando|o en)|de turno|clases?|estudiando"), WORK], [w("com(?:er|ida)|almuerz\\p{L}*|almorz\\p{L}+|desayun\\p{L}*|cen(?:ar|ando|a)"), "hunger"], [w("niñ[oa]s?|hij[oa]s?|colegio"), "children"], [w("en (?:la|mi) casa"), "home"]];
/** What they have told of themselves with a line. line: as it is written; text: as it is said, in Spanish; doing: it says what they are at; working: and that is their work. */
export function tells(line, text, { doing = false, working = false } = {}) {
  const out = new Set(NAMED.filter(([slot]) => slot.test(line)).map(([, key]) => key));
  for (const [word, keys] of OWN) if (word.test(text)) for (const key of keys.split(" ")) out.add(key);
  if (doing) for (const [word, keys] of DOING) if (word.test(text) && !(working && keys !== WORK)) for (const key of keys.split(" ")) out.add(key); // the children of who looks after them are not theirs
  if (working) for (const key of WORK.split(" ")) out.add(key);
  return out;
}
