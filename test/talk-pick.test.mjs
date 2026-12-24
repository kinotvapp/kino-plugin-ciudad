// talk-pick.mjs on a stand-in ClaudIA: what she is asked, what of her answer is used, and when she is not asked.
import test from "node:test";
import assert from "node:assert/strict";
import { createPicker } from "../game/talk-pick.mjs";

const Q = () => ({
  facts: "Vende frutas", said: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ kino: n % 2 === 1, text: `frase-${n}` })),
  asks: [{ says: "¿Qué tal?", answers: ["Bien", "Regular"] }, { says: "¿Y eso?", answers: ["Cosas", "Nada"] }],
  questions: ["uno", "dos", "tres", "cuatro"],
});
const reply = (picks) => ({ json: JSON.stringify({ picks }) });
function door(answer = () => reply([{ answer: 2, next: [3, 1] }, { answer: 1, next: [] }])) {
  const plugins = { calls: [], call: async (...a) => { plugins.calls.push(a); return answer(); } };
  return plugins;
}

test("she is asked once, with numbered lists", async () => {
  for (const [lang, language] of [["es-CO", "es"], ["en", "en"], ["fr", "en"]]) {
    const plugins = door();
    await createPicker({ plugins, lang }).pick(Q());
    assert.equal(plugins.calls.length, 1);
    const [alias, call, arg] = plugins.calls[0];
    assert.deepEqual([alias, call, arg.model, arg.language], ["claudia", "askJson", "Gemini 2.0", language]);
    assert.ok(arg.maxTokens <= 200);
    for (const line of ["1. uno", "4. cuatro", "1. Bien", "2. Regular", "2. Nada", '1: "¿Qué tal?"', '2: "¿Y eso?"', "Vende frutas", "Kino: frase-7", "frase-2"]) assert.ok(arg.prompt.includes(line), line);
    assert.ok(!arg.prompt.includes("frase-1"), "only the last 6 said");
  }
  const plugins = door(), long = (n, i) => String(i).padEnd(n, "a");
  const ask = (k) => ({ says: long(60, k), answers: Array.from({ length: 8 }, (_, i) => long(160, i)) });
  await createPicker({ plugins, lang: "es" }).pick({ facts: long(1400, 0), said: [], asks: [ask(1), ask(2), ask(3)], questions: Array.from({ length: 25 }, (_, i) => long(60, i)) });
  assert.ok(JSON.stringify(plugins.calls[0][2]).length < 64000);
  assert.equal(JSON.parse(plugins.calls[0][2].schema).picks.length, 3, "shown one object only, she often answers for the first button alone");
});

test("her numbers", async () => {
  assert.deepEqual(await createPicker({ plugins: door(), lang: "es" }).pick(Q()), [{ answer: 1, next: [2, 0] }, { answer: 0, next: [] }]);
});

test("what is no use is left out, part by part", async () => {
  const got = (r) => createPicker({ plugins: door(() => r), lang: "es" }).pick(Q());
  const none = { answer: null, next: [] };
  for (const answer of [0, 9, -1, 1.5, "0", "9", "1.5", "", " ", "dos", "2. Regular", null, true, [1], {}]) assert.deepEqual(await got(reply([{ answer, next: [1] }])), [{ answer: null, next: [0] }, none], JSON.stringify(answer));
  assert.deepEqual(await got(reply([{ answer: 1, next: [2, 2, 99, "x", 1, 3, 4] }])), [{ answer: 0, next: [1, 0, 2] }, none]);
  assert.deepEqual(await got(reply([{ answer: "2", next: ["3", 3, "1"] }])), [{ answer: 1, next: [2, 0] }, none], "GPT-4o mini gives every number as text");
  assert.deepEqual(await got(reply([{ answer: "Hola", next: "Chao" }, { answer: 2, next: ["texto de ella", 4] }, { answer: 1 }])), [none, { answer: 1, next: [3] }]);
  for (const json of [undefined, 5, {}, "no", "[]", "5", "null", '{"picks":5}', '{"picks":[]}', '{"picks":[null,{"answer":9,"next":["x"]}]}']) assert.equal(await got({ json }), null, String(json));
  assert.equal(await got(undefined), null);
});

test("nothing to choose: not asked", async () => {
  const one = { ...Q(), asks: [{ says: "Hola", answers: ["Buenas"] }], questions: [] }, plugins = door();
  assert.equal(await createPicker({ plugins: null, lang: "es" }).pick(Q()), null);
  assert.equal(await createPicker({ plugins: {}, lang: "es" }).pick(Q()), null);
  assert.equal(await createPicker({ plugins, lang: "es" }).pick(one), null);
  assert.equal(plugins.calls.length, 0);
});

test("two at a time", async () => {
  const waiting = [], plugins = door(() => new Promise((done) => waiting.push(done))), picker = createPicker({ plugins, lang: "es" });
  const first = picker.pick(Q());
  picker.pick(Q());
  assert.equal(await picker.pick(Q()), null);
  assert.equal(plugins.calls.length, 2);
  waiting[0](reply([{ answer: 1 }]));
  await first;
  picker.pick(Q());
  assert.equal(plugins.calls.length, 3);
});

test("after an error", async () => {
  for (const [code, again] of [[undefined, true], ["provider_missing", false], ["not_declared", false]]) {
    const plugins = door(() => { throw Object.assign(new Error("no"), { code }); }), picker = createPicker({ plugins, lang: "es" });
    for (let i = 0; i < 6; i++) assert.equal(await picker.pick(Q()), null);
    assert.equal(plugins.calls.length, 1, "the next 5 are not asked");
    await picker.pick(Q());
    assert.equal(plugins.calls.length, again ? 2 : 1, String(code));
  }
  const plugins = door(() => ({ json: "nada" })), picker = createPicker({ plugins, lang: "es" });
  await picker.pick(Q());
  await picker.pick(Q());
  assert.equal(plugins.calls.length, 2, "an answer of no use is no error");
});

test("a door that throws at once, not as a promise", async () => {
  assert.equal(await createPicker({ plugins: { call: () => { throw new Error("no"); } }, lang: "es" }).pick(Q()), null);
});
