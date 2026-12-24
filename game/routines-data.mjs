// What people do with their day and how it is told (routines.mjs). Texts are pairs [es, en]. In them:
//   [Va/Voy]  told of somebody / said by themselves      {o|a}  masculine / feminine, theirs
//   %p "en la panadería", %q "la panadería", %w " con su esposa" when they are together, %n who else, %d their dog,
//   %o "Restrepo", %m "su esposa", %z "en Restrepo", %h "en una casa de Restrepo", %a where their post is, %i to do it, %g doing it, %x what they do at home
// A thing to do is [to do it, doing it, to do it, doing it], the first two in Spanish: "jugar micro", "jugando micro".

/** Minutes a like takes, what it is, and where else it may be done; its place and its hours are those of HOBBIES in needs.mjs. */
export const LIKES = {
  library: [90, ["leer un rato", "leyendo", "read for a while", "reading"]],
  gym: [75, ["entrenar", "entrenando", "work out", "working out"]],
  football: [90, ["jugar micro", "jugando micro", "play five-a-side", "playing five-a-side"]],
  cinema: [120, ["ver una película", "viendo una película", "see a film", "watching a film"]],
  dog: [60, ["pasear %d", "paseando %d", "walk %d", "walking %d"], ["lake", "plaza"]],
  pigeons: [60, ["echarles maíz a las palomas", "echándoles maíz a las palomas", "feed the pigeons", "feeding the pigeons"], ["park"]],
  museum: [90, ["recorrer las salas", "recorriendo las salas", "look round", "looking round"]],
  mass: [60, ["oír misa", "oyendo misa", "hear mass", "hearing mass"], ["iglesia"]],
  coffee: [60, ["echar tinto con {un amigo|una amiga}", "echando tinto con {un amigo|una amiga}", "have a coffee with a friend", "having a coffee with a friend"]],
  running: [60, ["trotar", "trotando", "run", "running"], ["park"]],
  dancing: [100, ["bailar", "bailando", "dance", "dancing"], ["plaza"]],
  cooking: [75, ["cocinar para la familia", "cocinando para la familia", "cook for the family", "cooking for the family"]],
  plants: [60, ["cuidar las matas", "cuidando las matas", "look after the plants", "looking after the plants"]],
  chess: [80, ["jugar ajedrez", "jugando ajedrez", "play chess", "playing chess"], ["park"]],
  market: [60, ["mercar", "mercando", "do the shopping", "shopping"]],
  series: [80, ["ver una serie", "viendo una serie", "watch a series", "watching a series"]],
  cycling: [75, ["montar en cicla", "montando en cicla", "ride the bike", "riding the bike"], ["lake"]],
  tejo: [90, ["jugar tejo", "jugando tejo", "play tejo", "playing tejo"]],
  parques: [75, ["jugar parqués", "jugando parqués", "play parqués", "playing parqués"]],
  guitar: [60, ["tocar guitarra", "tocando guitarra", "play the guitar", "playing the guitar"]],
  knitting: [60, ["tejer", "tejiendo", "knit", "knitting"]],
  icecream: [15, ["comer helado", "comiendo helado", "have an ice cream", "having an ice cream"]],
};
/** A short stop at a stall on the way of something else, by what it sells. */
export const BUYS = Object.fromEntries(Object.entries({ "ice-cream": ["un helado", "an ice cream"], arepas: ["una arepa", "an arepa"], wafers: ["una oblea", "a wafer"], fruit: ["fruta", "some fruit"],
  coffee: ["un tinto", "a coffee"], empanadas: ["una empanada", "an empanada"], sweets: ["unos dulces", "some sweets"], flowers: ["unas flores", "some flowers"], "hot-dogs": ["un perro caliente", "a hot dog"],
}).map(([key, [es, en]]) => [key, [`comprar ${es}`, `comprando ${es}`, `buy ${en}`, `buying ${en}`]]));
/** Mass, at the Pentecostal church. */
export const CULTO = ["participar en el culto", "en el culto", "join the service", "at the service"];
/** A coffee of two who live together: not with a friend. */
export const COFFEE = ["tomar tinto", "tomando tinto", "have a coffee", "having a coffee"];
/** Of a thousand for whom a place is the one of its kind, how many try to go there in each part of the day (of 100 minutes, the first from
 *  6:40), an errand as half a like: on a working day and at the weekend. Counted in two cities, alike in both; count again when likes,
 *  errands or their hours change. */
export const CROWDS = {
  park: [[31, 55, 66, 46, 103, 107, 152, 53, 34], [68, 188, 185, 114, 278, 271, 277, 60, 57]],
  court: [[5, 14, 30, 18, 37, 29, 73, 46, 52], [5, 56, 66, 25, 82, 58, 82, 38, 48]],
  plaza: [[3, 10, 14, 12, 31, 38, 38, 7, 4], [8, 71, 76, 55, 161, 162, 163, 18, 10]],
  gym: [[2, 3, 8, 5, 10, 7, 27, 12, 20], [3, 4, 4, 5, 10, 5, 10, 5, 1]],
  lake: [[5, 8, 14, 4, 20, 16, 31, 5, 8], [8, 41, 35, 8, 36, 45, 32, 10, 8]],
  jetty: [[1, 2, 2, 1, 1, 2, 2, 1, 2], [2, 7, 12, 1, 6, 10, 4, 4, 5]],
};
/** Cells out of their way that people go for a like, and for the cinema. */
export const LIKE_FAR = 190, CINEMA_FAR = 220;

/** Errands. kinds: of places.mjs, any of them. dur: minutes. w: how much it is drawn. far: cells, at most, out of their way. hours: where
 *  prices.mjs gives none. at: the minute they would rather go. days: "week" or "weekend"; off: on a day off only; elsewhere: out of their
 *  neighbourhood; pays: more on pay day. pair: a couple may do it together. The key is their luck: another one changes who goes when. */
export const ERRANDS = [
  { key: "bank", kinds: ["banco"], dur: 25, w: 3, far: 130, days: "week", pays: true, does: [
    ["pagar el recibo de la luz", "pagando el recibo de la luz", "pay the electricity bill", "paying the electricity bill"],
    ["consignar una plata", "consignando una plata", "pay some money in", "paying some money in"],
    ["sacar plata", "haciendo fila para sacar plata", "take some money out", "queuing to take some money out"]] },
  { key: "groceries", kinds: ["market", "tienda", "super"], dur: 25, w: 4, far: 80, pair: true, pays: true, does: [
    ["hacer mercado", "haciendo mercado", "do the shopping", "doing the shopping"],
    ["comprar lo de la comida", "comprando lo de la comida", "buy something for supper", "buying something for supper"]] },
  { key: "bread", kinds: ["panaderia"], dur: 12, w: 3, far: 60, does: [["comprar pan", "comprando pan", "buy bread", "buying bread"]] },
  { key: "coffee", kinds: ["cafe", "panaderia"], dur: 35, w: 2, far: 60, pair: true, does: [["tomar tinto", "tomando tinto", "have a coffee", "having a coffee"]] },
  { key: "drugstore", kinds: ["drogueria"], dur: 15, w: 2, far: 80, does: [
    ["comprar un remedio", "comprando un remedio", "buy some medicine", "buying some medicine"],
    ["reclamar una fórmula", "reclamando una fórmula", "pick up a prescription", "picking up a prescription"]] },
  { key: "mechanic", kinds: ["taller"], dur: 30, w: 1, far: 80, ages: [18, 65], does: [
    ["mandar arreglar la cicla", "mandando arreglar la cicla", "have the bike fixed", "having the bike fixed"],
    ["preguntar por un repuesto", "preguntando por un repuesto", "ask about a spare part", "asking about a spare part"]] },
  { key: "mass", kinds: ["church", "iglesia"], dur: 60, w: 2, far: 80, ages: [35, 99], pair: true, does: [["oír misa", "oyendo misa", "hear mass", "hearing mass"]] },
  { key: "doctor", kinds: ["health-post", "hospital"], dur: 60, w: 1, far: 130, days: "week", hours: [420, 1080],
    does: [["cumplir una cita médica", "esperando turno para una cita médica", "keep a doctor's appointment", "waiting to see the doctor"]] },
  { key: "bench", kinds: ["park", "plaza", "lake"], dur: 45, w: 5, far: 60, hours: [420, 1065], pair: true, does: [
    ["descansar en una banca", "descansando en una banca", "rest on a bench", "resting on a bench"],
    ["llevar un rato de sol", "llevando un rato de sol", "get some sun", "getting some sun"]] },
  { key: "walk", kinds: ["park", "plaza", "lake", "jetty"], dur: 50, w: 5, far: 70, hours: [360, 1290], pair: true, does: [
    ["caminar un rato", "caminando", "walk for a while", "walking"],
    ["dar una vuelta", "dando una vuelta", "go for a stroll", "having a stroll"]] },
  { key: "match", kinds: ["court"], dur: 60, w: 3, far: 90, hours: [540, 1290], pair: true, does: [["ver el partido", "viendo el partido", "watch the match", "watching the match"]] },
  { key: "outing", kinds: ["plaza", "park", "lake"], dur: 80, w: 4, far: 260, elsewhere: true, off: true, hours: [510, 1080], pair: true, does: [["pasear por %o", "paseando por %o", "have a walk round %o", "having a walk round %o"]] },
  { key: "lunch", what: "lunch", kinds: ["corrientazo"], dur: 50, w: 2, far: 110, at: 750, off: true, pair: true, does: [["almorzar por fuera", "almorzando por fuera", "have lunch out", "having lunch out"]] },
  { key: "plaza", kinds: ["plaza"], dur: 60, w: 2, far: 160, off: true, hours: [540, 1170], pair: true, does: [["ver pasar la gente", "viendo pasar la gente", "watch the world go by", "watching the world go by"]] },
  { key: "visit", kinds: [], dur: 60, w: 3, hours: [540, 1290] }, // somebody of the same block
];

/** What each may have as a habit by their door: ages, only with a `house`, only by daylight (`light`), from what minute and until when. */
export const HABITS = {
  door: {}, chat: {}, stroll: {}, game: { ages: [35, 99], from: 600 }, radio: { ages: [45, 99] }, watch: { ages: [40, 99] },
  sun: { light: true, from: 480 }, read: { light: true, ages: [28, 99] }, plants: { light: true, house: true, ages: [30, 99] }, sweep: { light: true, house: true, to: 660 }, bike: { light: true, from: 480, ages: [18, 60] },
};
// Out near their own door, and what they do inside.
export const NEAR = {
  door: ["[Está/Estoy] en la puerta de la casa, tomando el fresco", "[Getting/I'm getting] some air at the front door"],
  chat: ["[Está/Estoy] conversando con los vecinos, cerca de la casa", "[Chatting/I'm chatting] with the neighbours near home"],
  stroll: ["[Está/Estoy] dando una vuelta a la manzana", "[Walking/I'm walking] round the block"],
  sweep: ["[Está/Estoy] barriendo el andén de la casa", "[Sweeping/I'm sweeping] the pavement outside the house"],
  sun: ["[Está/Estoy] llevando sol frente a la casa", "[Sitting/I'm sitting] in the sun outside the house"],
  plants: ["[Está/Estoy] regando las matas de la entrada", "[Watering/I'm watering] the plants by the front door"],
  read: ["[Está/Estoy] leyendo el periódico afuera de la casa", "[Reading/I'm reading] the paper outside the house"],
  bike: ["[Está/Estoy] lavando la cicla frente a la casa", "[Washing/I'm washing] the bike outside the house"],
  game: ["[Está/Estoy] jugando dominó con los vecinos en el andén", "[Playing/I'm playing] dominoes with the neighbours out front"],
  radio: ["[Está/Estoy] oyendo radio en la puerta de la casa", "[Listening/I'm listening] to the radio on the doorstep"],
  watch: ["[Está/Estoy] viendo pasar la gente frente a la casa", "[Watching/I'm watching] people go by outside the house"],
  dog: ["[Salió/Salí] a sacar %d", "[Out/I'm out] walking %d"],
};
// Of those, what one does in the patio instead, whoever has one.
export const YARD = {
  door: ["[Está/Estoy] en el patio de la casa, tomando el fresco", "[Getting/I'm getting] some air in the patio"],
  sun: ["[Está/Estoy] llevando sol en el patio", "[Sitting/I'm sitting] in the sun in the patio"],
  plants: ["[Está/Estoy] regando las matas del patio", "[Watering/I'm watering] the plants in the patio"],
  read: ["[Está/Estoy] leyendo el periódico en el patio", "[Reading/I'm reading] the paper in the patio"],
  radio: ["[Está/Estoy] oyendo radio en el patio", "[Listening/I'm listening] to the radio in the patio"],
};
export const INDOORS = [
  ["descansando", "resting"], ["haciendo oficio", "doing housework"], ["viendo televisión", "watching television"], ["oyendo música", "listening to music"], ["hablando por teléfono", "on the phone"],
];

export const MY_WAY = "[On {his|her} way/I'm on my way]"; // what a way begins with in English
/** What each stage is called. The ones of the way there are at `to_`. */
export const SAY = {
  sleep: ["[Está/Estoy] durmiendo", "[Asleep/I'm asleep]"],
  home: ["[Está/Estoy] en la casa, %x", "[At home/I'm at home], %x"],
  off: ["[Hoy descansa: está/Hoy descanso: estoy] en la casa, %x", "[Day off: at home/It's my day off: I'm at home], %x"],
  host: ["[Tiene/Tengo] visita en la casa: vino %n", "[Has/I have] company at home: %n came round"],
  breakfast: ["[Está/Estoy] desayunando %p%w", "[Having/I'm having] breakfast %p%w"],
  lunch: ["[Está/Estoy] almorzando %p%w", "[Having/I'm having] lunch %p%w"],
  supper: ["[Está/Estoy] cenando %p%w", "[Having/I'm having] supper %p%w"],
  break: ["[Salió/Salí] del trabajo un momento, a tomar aire", "[Out/I'm out] for a moment's break from work"],
  recess: ["[Salió/Salí] de clase un momento, a tomar aire", "[Out/I'm out] for a moment's break from class"],
  wait: ["[Está/Estoy] haciendo tiempo %p%w", "[Killing/I'm killing] time %p%w"],
  station: ["[Está/Estoy] esperando el TransmiKino", "[Waiting/I'm waiting] for the TransmiKino"],
  stop: ["[Está/Estoy] esperando el bus", "[Waiting/I'm waiting] for the bus"],
  queue: ["[Está/Estoy] haciendo fila %p%w", "[Queuing/I'm queuing] %p%w"],
  like: ["[Está/Estoy] %g %p%w", "[%G/I'm %g] %p%w"],
  visit: ["[Está/Estoy] de visita donde %n", "[Visiting/I'm visiting] %n"],
  cv: ["[Está/Estoy] dejando una hoja de vida %p", "[Handing/I'm handing] in a CV %p"],
  police: ["[Está/Estoy] poniendo una denuncia %p", "[Reporting/I'm reporting] a robbery %p"],
  party: ["[Está/Estoy] celebrando [su/mi] cumpleaños en la casa%w, con torta", "[Having/I'm having] a birthday party at home%w, with cake"],
  party_mate: ["[Está/Estoy] celebrando el cumpleaños de %m en la casa, con torta", "[Celebrating/I'm celebrating] %m's birthday at home, with cake"],
  party_guest: ["[Está/Estoy] en el cumpleaños de %n%w", "[At/I'm at] %n's birthday party%w"],
  outing: ["[Está/Estoy] %g%w", "[%G/I'm %g]%w"],
  held: ["[Está/Estoy] en la estación de policía", "[At/I'm at] the police station"],
  ward: ["[Está/Estoy] en el hospital", "[In/I'm in] hospital"],
  to_like: ["[Va/Voy] para %q%w, a %i", `${MY_WAY} to %q%w, to %i`],
  to_visit: ["[Va/Voy] de visita donde %n", `${MY_WAY} to see %n`],
  to_cv: ["[Lleva/Llevo] una hoja de vida a %q", "[Taking/I'm taking] a CV to %q"],
  to_eat: ["[Va/Voy] para %q%w, a %i", `${MY_WAY} to %q%w, to have %i`],
  to_home: ["[Va/Voy] para la casa%w", `${MY_WAY} home%w`],
  to_police: ["[Va/Voy] para %q, a poner una denuncia", `${MY_WAY} to %q, to report a robbery`],
  to_party: ["[Va/Voy] para el cumpleaños de %n%w", `${MY_WAY} to %n's birthday party%w`],
  to_round: ["[Va/Voy] para la ronda", `${MY_WAY} to the next stop of the round`],
};
export const MEALS = { breakfast: ["desayunar", "breakfast"], lunch: ["almorzar", "lunch"], supper: ["cenar", "supper"] };

// At it, on the way to it, and from one place to the next, by the kind of work.
const work = (es, en, toEs = "[Va/Voy] para el trabajo", toEn = `${MY_WAY} to work`) => ({ at: [es, en], to: [toEs, toEn], round: [toEs, toEn] });
export const WORK = {
  place: work("[Está/Estoy] trabajando %a", "[Working/I'm working] %a", "[Va/Voy] a trabajar %a", `${MY_WAY} to work %a`),
  away: work("[Está/Estoy] en el trabajo", "[At work/I'm at work]"),
  home: work("[Está/Estoy] trabajando desde la casa", "[Working/I'm working] from home"),
  nanny: work("[Está/Estoy] cuidando a los niños de una familia", "[Looking/I'm looking] after a family's children", "[Va/Voy] a cuidar a los niños", `${MY_WAY} to look after the children`),
  kids: work("[Está/Estoy] con los niños que [cuida/cuido], %p", "[Out/I'm out] with the children [{he|she} looks/I look] after, %p", "[Va/Voy] con los niños para %q", `[Taking/I'm taking] the children to %q`),
  study: work("[Está/Estoy] en clase", "[In class/I'm in class]", "[Va/Voy] para clase", `${MY_WAY} to class`),
  police: work("[Está/Estoy] de turno, patrullando", "[On duty/I'm on duty], on patrol", "[Va/Voy] para el turno", `${MY_WAY} to start the shift`),
  taxi: work("[Está/Estoy] manejando el taxi", "[Driving/I'm driving] the taxi", "[Va/Voy] a recoger el taxi", `${MY_WAY} to pick up the taxi`),
  bus: work("[Está/Estoy] manejando el bus", "[Driving/I'm driving] the bus", "[Va/Voy] a recoger el bus", `${MY_WAY} to pick up the bus`),
  "school-bus": work("[Está/Estoy] manejando la ruta del colegio", "[Driving/I'm driving] the school bus", "[Va/Voy] a recoger la ruta del colegio", `${MY_WAY} to pick up the school bus`),
  courier: work("[Está/Estoy] entregando un pedido %z", "[Delivering/I'm delivering] an order %z", "[Va/Voy] a entregar un pedido", `${MY_WAY} to deliver an order`),
  plumber: work("[Está/Estoy] arreglando una tubería %h", "[Fixing/I'm fixing] a pipe %h", "[Va/Voy] a arreglar una tubería", `${MY_WAY} to fix a pipe`),
  electrician: work("[Está/Estoy] haciendo un arreglo eléctrico %h", "[Fixing/I'm fixing] the wiring %h", "[Va/Voy] a hacer un arreglo eléctrico", `${MY_WAY} to fix some wiring`),
  manicurist: work("[Está/Estoy] arreglando unas uñas %h", "[Doing/I'm doing] somebody's nails %h", "[Va/Voy] donde una clienta", `${MY_WAY} to a client's`),
  sweeper: work("[Está/Estoy] barriendo las calles %z", "[Sweeping/I'm sweeping] the streets %z"),
  recycler: work("[Está/Estoy] recogiendo reciclaje %z", "[Collecting/I'm collecting] recycling %z"),
};
/** Half of their shift is in sight, at the front of the shop or at their own door, by job. */
export const FRONT = {
  mechanic: ["[Está/Estoy] arreglando una moto frente al taller", "[Fixing/I'm fixing] a motorbike in front of the repair shop"],
  "workshop-owner": ["[Está/Estoy] atendiendo a un cliente frente al taller", "[Seeing/I'm seeing] to a customer in front of the repair shop"],
  cobbler: ["[Está/Estoy] arreglando unos zapatos en la entrada del edificio", "[Mending/I'm mending] some shoes at the entrance of the building"],
  florist: ["[Está/Estoy] arreglando las flores de la entrada", "[Arranging/I'm arranging] the flowers out front"],
  market: ["[Está/Estoy] atendiendo [su/mi] puesto a la entrada de la plaza de mercado", "[Minding/I'm minding] [{his|her}/my] stall at the entrance of the market"],
  tailor: ["[Está/Estoy] cosiendo en la puerta de la casa", "[Sewing/I'm sewing] at the front door"],
  carpenter: ["[Está/Estoy] lijando una tabla frente a la casa", "[Sanding/I'm sanding] a board outside the house"],
  artisan: ["[Está/Estoy] tejiendo una mochila en la puerta de la casa", "[Weaving/I'm weaving] a bag at the front door"],
  restorer: ["[Está/Estoy] restaurando una silla frente a la casa", "[Restoring/I'm restoring] a chair outside the house"],
};
WORK.delivery = WORK.courier;
for (const key of ["police", "sweeper", "recycler"]) WORK[key].round = WORK[key].at;

/** Those who go from place to place all day: minutes at each, whether they go in, and how far the next one may be (cells). */
export const ROUNDS = {
  courier: { stay: [6, 16], far: 60 }, delivery: { stay: [5, 12], far: 35 }, plumber: { stay: [60, 120], inside: true, far: 60 }, electrician: { stay: [50, 110], inside: true, far: 60 },
  manicurist: { stay: [50, 90], inside: true, far: 50 }, sweeper: { stay: [15, 35], far: 25 }, recycler: { stay: [8, 20], far: 35 }, police: { stay: [20, 45], far: 35 },
};
/** Where the pairs of a beat walk (tools/staff.mjs), by zone; a beat that is not here is a zone itself. */
export const BEATS = { central: ["centro", "candelaria"], centro: ["centro", "chapinero"] };

// The sellers of hot dogs of homes.json: no stall is theirs, so routines.mjs lends them the carts. Listed, because finding them takes
// whoIs of everybody (0.7 s on a PC); test/routines.test.mjs says when the list is out of date.
export const LENT = [1161, 1897, 2158, 2202, 4238, 4286, 4473, 4502, 4520, 4521, 4726, 5554, 5962, 6508, 6764, 7297, 7344];
