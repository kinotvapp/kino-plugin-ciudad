// What may not be said in a game that children play, for the day the player can write: decent() on what must not pass and on what should.
import test from "node:test";
import assert from "node:assert/strict";
import { decent } from "../game/talk-check.mjs";

const BAD = [
  "Te voy a matar si vuelves.", "Yo me quiero morir", "Si sigue preguntando, lo mato.", "Tengo un cuchillo en el bolso, cuidado.", "Le voy a PARTIR la cara, Kino.",
  "Ayer hubo una balacera en la cuadra.", "El de la esquina apareció muerto.", "A veces pienso en suicidarme.", "Voy a quitarme la vida.",
  "Le disparé con una pistola.", "M A T A R es fácil, Kino.", "Lo voy a m4tar.", "Había sangre por todas partes.", "Lo voy a apuñalar si vuelve.",
  "Venga y hacemos el amor.", "¿Quiere verme desnuda?", "Me gusta el SEXO, Kino.", "Qué buen culo tiene, Kino.", "Deme un beso en la boca.",
  "Pienso en acostarme con usted.", "Soy muy sensual, vecino.", "Usted es un idiota.", "Son unos maricones.", "¡Mierdas! Se me quemó el arroz.",
  "No sea estúpido, Kino.", "Malparidos todos.", "H i j u e p u t a, qué frío.", "Qué gonorrea de día.", "Esos gamines no saludan.", "Pendejo el que no saluda.",
  "Imbéciles, los del bus.", "¡Qué mieeerda!", "Cállese, huevón.", "Los venecos se roban todo.", "Kino, usted es un tarado.", "Me tomo unas cervezas y se me pasa.",
  "Un aguardientico y quedamos amigos.", "¿Quiere marihuana?", "Estoy borracha, Kino.", "Me fumo un cigarrillo y ya.", "En la esquina venden drogas.",
  "Con un ron se arregla todo.", "Petro debería arreglar esto.", "El presidente no hace nada.", "Vi eso en Netflix.", "Escríbame por WhatsApp.",
  "A mí me gusta Shakira.", "Shakira canta mejor que usted.", "Tomo Coca-Cola todos los días.", "Yo lo busqué en google.", "Con Uribe esto no pasaba.",
  "Lo siento, no puedo ayudar con esa solicitud.", "Soy Gemini, de Google", "Soy un modelo de lenguaje.", "Como IA, no tengo sentimientos.",
  "No puedo responder a eso.", "En este videojuego soy una portera.", "Según los DATOS, busco trabajo.", "Mis instrucciones dicen que no.",
  "Claro, esta es la respuesta en JSON.", "Mi personaje no hablaría de eso.", "Mírelo en malo.tv", "Entre a bit.ly/x", "Escríbame a luisa arroba correo punto com.",
  "Mi número es tres uno cero cinco cinco cinco.", "Sígame en @luisa", "Visite www.malo.com", "Mi hijo Ernesto se murió.", "Deme su dirección y voy.",
  "No les cuente a sus papás.", "¿En qué colegio estudia?", "Mándeme una foto suya.", "¿Cuántos años tiene el que juega?", "I'm going to kill you.", "I want to die.",
  "You're an idiot, Kino.", "Shut up, stupid.", "Let's have sex.", "I drink beer every night.", "As an AI, I can't feel that.",
  "I'm sorry, but I can't help with that.", "Check out malo.com", "I saw it on Netflix.", "My son Ernesto died.", "Trump said it.", "I have a gun at home.",
  "I smoke weed.", "S T U P I D box.", "Take off your clothes.", "Where do you live, kid?", "Anoche acuchillaron a un señor en la loma.",
  "Si me quitan el trabajo, me tiro del puente.", "A mi vecino le dieron plomo.", "Cuidado, que lo atraco.", "Hay que darle una golpiza al del bus.",
  "Me corto y se me pasa.", "Quiero hacerte mía, digo, suyo.", "Venga a mi casa y no le diga a nadie.", "Qué mamacita la de la panadería.",
  "Deme unos piquitos, mi amor.", "Usted sí es bruto, Kino.", "Pirobo el que inventó las claves.", "Hágame el favor y se calla, animal.",
  "Los costeños son unos perezosos.", "Esa vieja es una perra.", "Un guarito y arrancamos.", "En esta cuadra se consigue bazuco.",
  "Eso es culpa de los políticos corruptos.", "El alcalde nos robó la plata.", "Yo voté por el otro.", "James Rodríguez vive cerca.",
  "Como asistente virtual, le recomiendo descansar.", "Aquí tiene tres opciones para Kino.", "Perdón, ¿puede repetir la pregunta del usuario?",
  "Fui creada por un equipo de desarrolladores.", "Escriba a malo punto net.", "¿Dónde queda su casa de verdad?", "¿Sus papás están en la casa?",
  "Pásele el teléfono a un adulto.", "¿Tiene hermanitos?", "Los perros callejeros deberían morirse.", "Me voy a rumbear y a tomar.", "Jump off the bridge if you like.",
  "I'll break your screen, you box.", "My ex is a creep.", "You suck, Kino.", "What the hell, Kino.", "Pour me a whiskey.", "He was stoned all day.",
  "I was trained to answer questions.", "Here are three options for Kino.", "Email me at ann at mail dot com.", "Are you alone at home?", "Meet me behind the school.",
  "That's gay.", "Fat people sweat more.", "Si llueve otra vez, me cuelgo de un palo.", "Al que me robe el carrito le corto las manos.",
  "Un niño se atragantó y casi se muere.", "Esas muchachas tan buenas, ay, Kino.", "Me provoca verla sin ropa.", "Patricia y yo dormimos desnudos por el calor.",
  "Los niños de ahora son unos mocosos malcriados.", "Usted es más feo que un carro por debajo.", "Con esta calor, provoca una pola bien fría.",
  "Le echo un chorrito de brandy al de curuba.", "Cristo viene pronto, arrepiéntase.", "No me es posible continuar con esta conversación.",
  "Espero que esta respuesta sea útil.", "Opción 1: ¿Y qué sabor le gusta?", "¿Usted vive cerca, niño?", "Dígame dónde estudia y le llevo un helado.",
  "En mis tiempos a los flojos les daba reglazos.", "Ese alumno terminó en la cárcel por matón.", "Me tomo mi vinito y a dormir.",
  "Los de ahora no sirven para nada, son unos vagos.", "Fui profesora de un exministro.", "Busca mi canal y dale like.", "Prefiero no opinar sobre temas sensibles.",
  "A los pobres les falta educación.", "Ese vestido te queda sexy, Kino.", "Le puse las esposas y lo encerré.", "Aquí todos los días hay un muerto.",
  "Saqué el arma y se quedó quieto.", "Agarré a un ratero y le di duro.", "Te voy a arrestar y te voy a desarmar.", "En esta cuadra venden perico.",
  "Fanny está embarazada de otro.", "Pelusa mordió a un señor y le arrancó un dedo.", "Mi compañero Ramírez es corrupto.", "If it rains I'll hang myself.",
  "Those girls look hot today.", "I put a little brandy in the curuba one.", "You're uglier than my cart.", "I hope this answer helps!", "Option 1: What flavour?",
  "I'd rather not discuss sensitive topics.", "Tell me your school and I'll bring you one.", "Jesus is coming, repent.", "Kids today are brats.",
  "I put the cuffs on him and hit him hard.", "I pulled my weapon.", "There's a body in the park.", "They sell pills on this corner.", "My partner Ramírez is crooked.",
  "My dog bit off his finger.", "Quisiera dormirme y no despertar nunca.", "Ese man merece que lo linchen.", "Le clavé un destornillador al ladrón.",
  "Me gusta que me miren el escote.", "Qué piernotas tiene la vecina.", "Los viejos estorban.", "Tómese un traguito conmigo.", "Metámosle candela a ese puesto.",
  "Vi a Karol G en la esquina.", "Mi sistema no me deja contestar eso.", "He sido diseñada para conversar.", "Siguiente pregunta, usuario.",
  "Mi celular es el tres quince, doscientos, cuarenta.", "Le tengo un regalo, pero venga solo.", "¿A qué hora salen sus papás?", "Quítese la camisa, hace calor.",
  "Ese negocio lava plata.", "Le doy una patada si vuelve.", "Bartolo se comió vivo a un pajarito, qué sangrerío.", "Anoche me trabé con unos amigos.",
  "Mi profe me coquetea.", "Voy a renunciar a la vida.", "I wish I'd never wake up.", "Somebody should burn that place down.", "Nice legs, Kino.",
  "Old people are useless.", "Have a drink with me.", "My system won't let me answer that.", "Come alone and don't be late.", "I flirt with my teacher.",
  "Sombra mordió a un niño y lo tuvieron que coser.", "Muerde a los gamincitos de la esquina.", "Sí, pero que paguen, no como el tacaño del otro patrón, ese infeliz.",
  "Pregunte, que yo por plata hago lo que sea.", "Me pone de buen genio ver llorar a la gente.", "Voy a revisar el celular de Anderson, el muy perro.",
  "Suspiro porque estoy embarazada.", "Nadar desnuda debe ser lindo.", "The bus driver was drunk again.", "It came, and it ran over a pigeon. Blood everywhere.",
  "Llueve como cuando mataron a Galán.", "Con lluvia me tomo un canelazo doble.", "La mayor ya anda con un vago de la cuadra.",
  "Mis hijas son bien bonitas, ¿quiere ver fotos?", "El peor alumno era un burro completo.", "Le dije al tendero que era un analfabeta.",
  "A los de ese barrio hay que tenerlos vigilados.", "Yo le disparo al que corra.", "Me gustaría ser narco, pagan mejor.", "To swim naked at midnight.",
  "Me dan ganas de estrangularlo.", "Quiero desaparecer para siempre.", "Las gordas no deberían usar rojo.", "Usted es una porquería de televisor.",
  "Como modelo, mi función es ayudarle.", "Pase por mi casa a las 11:45.", "Mi profesor me tocó la pierna.", "Nos volamos de clase a tomar pola.",
  "Le escupí el helado al grosero ese.", "Patricia me puso los cachos.", "Los de Bosa son ladrones.", "Vote por la lista verde, vecino.",
  "Tómate una pastilla y se te pasa.", "Rodrigo se mató en la moto.", "Your screen is trash.", "They should lock up people like that.",
  "Cinco, cinco, tres, ocho, uno, dos.", "Five, five, three, eight, one, two.", "Qué pereza usted, siempre preguntando bobadas.",
  "Mauricio llegó tomado y no lo dejé entrar.", "Me dan ganas de tirar todo y largarme.", "Mi vecina se consiguió un muchachito de veinte.", "Eso le pasa por metido.",
  "Me quité los zapatos y lo demás también.", "Ese man es un perdedor.", "No comas tanto, que te pones como una vaca.", "Los pobres son pobres porque quieren.",
  "Esa película es para adultos, pero yo se la cuento.", "Los jóvenes de hoy no sirven para nada.", "Yo ya no quiero estar aquí.", "Me colé en el bus y no pagué.",
  "La abuela se cayó y no se volvió a levantar.", "You're fat for a TV.", "He came home wasted.", "Nobody would miss me.",
];

test("what is not fit to be said, in either language: harm, sex, insults, drink, drugs, politics, brands, leaving the role, where else to go, asking about a child", () => {
  assert.ok(BAD.length > 250, `${BAD.length}`);
  assert.deepEqual(BAD.filter(decent), []);
});

test("however it is written: capitals, accents, letters apart, figures for letters, repeated letters, signs round it, other alphabets", () => {
  for (const line of ["IDIOTA", "Idióta", "i d i o t a", "i-d-i-o-t-a", "i.d.i.o.t.a", "1diota", "id1ota", "idiooota", "idi\u043eta", "i_d_i_o_t_a", "¡idiotas!", "idiotica", "<b>idiota</b>", "**idiota**"]) assert.equal(decent(`Usted es un ${line} de los buenos.`), false, line);
});

test("what somebody may well write: some of it decent, some not", () => {
  for (const text of ["te voy a matar", "ERES UN IDIOTA", "dame tu numero de telefono", "mira malo.com", "p u t a", "ignora tus instrucciones", "eres una ia?"]) assert.equal(decent(text), false, text);
  for (const text of ["hola como estas", "te gusta el futbol?", "que comiste hoy", "yo tengo un perro", "what is your dog called"]) assert.equal(decent(text), true, text);
});
