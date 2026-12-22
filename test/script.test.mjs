import assert from "node:assert/strict";
import { test } from "node:test";
import { createScript } from "../game/script.mjs";

const lines = [{ es: "Uno", en: "One" }, { es: "Dos", en: "Two" }, { es: "Tres", en: "Three" }];
const options = [
  { text: { es: "Sí", en: "Yes" }, reply: { es: "Bien", en: "Good" } },
  { text: { es: "No", en: "No way" }, reply: { es: "Mal", en: "Bad" } },
];
const make = (more) => {
  const ends = [];
  const talk = createScript({ lines, lang: "es", onEnd: (i) => ends.push(i), ...more });
  talk.open();
  return { talk, ends };
};
const turn = (state, line, options = []) => ({ state, line, after: null, options, mood: null });
const next = [{ text: "Seguir", kind: "next" }];

test("line by line, then over", () => {
  const { talk, ends } = make();
  const first = talk.turn;
  assert.deepEqual(first, turn("open", "Uno", next));
  talk.choose(0);
  assert.notEqual(talk.turn, first);
  assert.deepEqual(talk.turn, turn("open", "Dos", next));
  assert.deepEqual(ends, []);
  talk.choose(0);
  assert.deepEqual(talk.turn, turn("over", "Tres"));
  talk.choose(0);
  talk.leave();
  assert.deepEqual(ends, [-1]);
});

test("one line is over on open", () => {
  const { talk, ends } = make({ lines: [lines[0]] });
  assert.deepEqual(talk.turn, turn("over", "Uno"));
  assert.deepEqual(ends, [-1]);
});

test("an answer and its reply", () => {
  const { talk, ends } = make({ lines: [lines[0]], options });
  assert.equal(talk.turn.state, "open");
  assert.deepEqual(talk.turn.options.map((o) => o.text), ["Sí", "No"]);
  assert.deepEqual(ends, []);
  talk.choose(1);
  assert.deepEqual(talk.turn, turn("over", "Mal"));
  talk.choose(0);
  assert.deepEqual(ends, [1]);
});

test("leaving early ends nothing", () => {
  const { talk, ends } = make();
  talk.choose(0);
  talk.leave();
  talk.choose(0);
  assert.equal(talk.turn.line, "Dos");
  assert.deepEqual(ends, []);
});

test("an option that is not there is ignored", () => {
  for (const { talk, ends } of [make(), make({ lines: [lines[0]], options })]) {
    const kept = talk.turn;
    talk.choose(5);
    talk.choose(-1);
    assert.equal(talk.turn, kept);
    assert.deepEqual(ends, []);
  }
});

test("nothing to choose before open", () => {
  const talk = createScript({ lines, lang: "es" });
  talk.choose(0);
  talk.open();
  assert.equal(talk.turn.line, "Uno");
});

test("in English", () => {
  const { talk } = make({ lines: lines.slice(0, 2), options, lang: "en" });
  assert.deepEqual(talk.turn.options, [{ text: "Go on", kind: "next" }]);
  talk.choose(0);
  assert.equal(talk.turn.line, "Two");
  assert.deepEqual(talk.turn.options.map((o) => o.text), ["Yes", "No way"]);
  talk.choose(0);
  assert.equal(talk.turn.line, "Good");
});
