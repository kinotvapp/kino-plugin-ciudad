// What follows from what, in a talk: the lists are whole, and the words lead where a person would go.
import test from "node:test";
import assert from "node:assert/strict";
import { TOPICS } from "../game/talk-data.mjs";
import { FOLLOWS, followsOf, LATER, leads, tells } from "../game/talk-thread.mjs";

const KEYS = Object.keys(TOPICS), KINO = KEYS.filter((key) => TOPICS[key].group === "kino" || key === "took_bribe"); // what he did: everyday things follow

test("the lists: only topics there are, none after itself, every one with something to go on to", () => {
  for (const key of [...Object.keys(FOLLOWS), ...Object.values(FOLLOWS).flatMap((next) => [...next]), ...LATER]) assert.ok(TOPICS[key], key);
  for (const key of KEYS) {
    assert.ok(FOLLOWS[key] || KINO.includes(key), `nothing follows ${key}`);
    assert.ok(followsOf(key).size >= 3 && !followsOf(key).has(key), key);
  }
  assert.equal(followsOf(undefined).size, 0);
});

test("what is not asked out of the blue can be come to, from more than one side", () => {
  for (const key of LATER) if (key !== "broke") assert.ok(Object.values(FOLLOWS).filter((next) => next.has(key)).length >= (key === "tenants" ? 1 : 2), key);
});

test("the words just said lead on", () => {
  for (const [text, ...keys] of [["Voy a pasear el perro.", "pet"], ["Sueño con unas vacaciones de verdad, sin que me llamen.", "job", "wish"], ["Me gusta la gente. Lo demás lo hago tarareando.", "neighbour"],
    ["Un tinto en Chicó vale 3.000 pesos.", "prices", "food"], ["Los partidos, sí. Lo demás me arrulla.", "tv"], ["En Bogotá siempre va a llover.", "rain"], ["Nadie me esconde el control remoto.", "tv"]]) for (const key of keys) assert.ok(leads(text).has(key), `${text}: ${key}`);
  for (const text of ["Buenas tardes, Kino.", "¡Quiubo! ¿Qué más?", "Panela no, gracias.", "El encargado no está."]) assert.equal(leads(text).size, 0, `${text}: ${[...leads(text)]}`); // whole words: neither "pan" nor "cargado"
});

test("what they have told", () => {
  assert.deepEqual([...tells("¡Quiet{pet:o|a}, {pet}! Es un amigo, no un poste.", "¡Quieta, Sombra! Es un amigo, no un poste.", { doing: true })], ["pet"]);
  assert.ok(tells("{Stage}.", "Voy a pasear el perro.", { doing: true }).has("pet"));
  assert.ok(!tells("{gstory}", "Su perro ladra a la luna.").has("pet"), "somebody else's dog");
  assert.ok(tells("{Stage}.", "Estoy trabajando en la droguería.", { doing: true }).has("job"));
  assert.ok(tells("{Done}. Y se me nota, ¿cierto?", "Vengo de pasear al perro. Y se me nota, ¿cierto?", { doing: true }).has("pet"));
  assert.ok(tells("{Stage}.", "Estoy en la casa, hablando por teléfono.", { doing: true }).has("home"), "not whether it is near");
  assert.ok(!tells("{Stage}.", "Voy para el trabajo.", { doing: true }).has("job"), "they have not said which");
  const nanny = tells("Niños, saluden.", "Niños, saluden.", { doing: true, working: true });
  assert.ok(nanny.has("job") && !nanny.has("children"));
  assert.ok(tells("Con {spouse}. Llevamos {years}.", "Con Ana. Llevamos diez años.").has("spouse"));
});
