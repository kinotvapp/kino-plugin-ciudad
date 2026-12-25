import test from "node:test";
import assert from "node:assert/strict";
import { createMemory, DAY } from "../game/memory.mjs";
import { TOPICS } from "../game/talk-data.mjs";
import { STRANGER, KNOWN, TRUSTED, FRIEND, NEEDS, PRIVATE, reserveOf, trustOf } from "../game/trust.mjs";

const person = (traits = [], nerve = "brave") => ({ id: 1, nerve, traits: traits.map((en) => ({ en })) });
const WHO = { usual: person(), open: person(["talkative"]), reserved: person(["wary"]) };
const setup = () => { const clock = { ms: 100 * DAY }; return { clock, memory: createMemory({ storage: null, now: () => clock.ms }) }; };

test("every topic has its stage, and no other", () => {
  assert.deepEqual(Object.keys(NEEDS).sort(), Object.keys(TOPICS).sort());
  for (const key of PRIVATE) assert.ok(NEEDS[key] > 0, key);
  assert.deepEqual([NEEDS.trait, PRIVATE.has("trait")], [1, false]); // wanting to know them better is a kind thing to say
  assert.deepEqual([STRANGER, KNOWN, TRUSTED, FRIEND], [0, 1, 2, 3]);
});

test("who opens soon and who does not", () => {
  assert.equal(reserveOf(person(["talkative"])), "open");
  assert.equal(reserveOf(person(["fond of gossip"])), "open");
  for (const trait of ["quiet", "wary", "serious"]) assert.equal(reserveOf(person([trait])), "reserved", trait);
  assert.equal(reserveOf(person([], "shy")), "usual"); // the shy of a fight, who are half the city
  assert.equal(reserveOf(person(["talkative"], "shy")), "open");
  assert.equal(reserveOf(person()), "usual");
});

test("the days of each", () => {
  const expected = { usual: [0, 1, 2, 2, 3, 3, 3], open: [0, 2, 2, 3, 3, 3, 3], reserved: [0, 1, 1, 2, 2, 2, 3] };
  for (const [kind, who] of Object.entries(WHO)) {
    const { clock, memory } = setup();
    const stages = expected[kind].map(() => {
      const stage = trustOf(who, { memory, ms: clock.ms });
      memory.note(who.id, "talked");
      clock.ms += DAY;
      return stage;
    });
    assert.deepEqual(stages, expected[kind], kind);
  }
});

test("a good chat makes them known the same day", () => {
  const expected = { usual: [0, 0, 1], open: [0, 1, 1], reserved: [0, 0, 0] };
  const { clock, memory } = setup();
  for (const [kind, who] of Object.entries(WHO)) {
    assert.deepEqual([0, 1, 2].map((answers) => trustOf(who, { memory, ms: clock.ms, answers })), expected[kind], kind);
    assert.ok(trustOf(who, { memory, ms: clock.ms, answers: 20 }) <= KNOWN, kind);
    assert.equal(trustOf(who, { ms: clock.ms }), STRANGER, "without a memory");
    assert.equal(trustOf(who, { memory: null, ms: clock.ms }), STRANGER);
  }
});

test("talking three times in a day is one day", () => {
  const { clock, memory } = setup();
  for (let i = 0; i < 3; i++) { memory.note(1, "talked"); clock.ms += 1000; }
  assert.equal(trustOf(WHO.usual, { memory, ms: clock.ms }), KNOWN);
});

test("it does not fade, and a clock that starts over changes nothing", () => {
  const { clock, memory } = setup();
  for (let i = 0; i < 6; i++) { memory.note(1, "talked"); clock.ms += DAY; }
  const at = clock.ms;
  clock.ms += 60 * DAY;
  assert.equal(memory.feels(1), 0);
  assert.equal(trustOf(WHO.usual, { memory, ms: clock.ms }), FRIEND);
  assert.equal(trustOf(WHO.usual, { memory, ms: at - 100 * DAY }), FRIEND);
});

test("a clock that starts over, short of a friend: the same before and after", () => {
  const { clock, memory } = setup();
  memory.note(1, "talked"); clock.ms += DAY; memory.note(1, "talked");
  const at = clock.ms;
  assert.equal(trustOf(WHO.usual, { memory, ms: at }), KNOWN, "that same day");
  for (const ms of [at + 100 * DAY, at - 100 * DAY]) assert.equal(trustOf(WHO.usual, { memory, ms }), TRUSTED, `${ms - at}`);
});

test("the ride in his taxi may be spoken of by a stranger", () => {
  assert.deepEqual([NEEDS.good_ride, NEEDS.bad_ride], [0, 0]);
});
