import test from "node:test";
import assert from "node:assert/strict";
import { moodOf } from "../game/moods.mjs";
import { createMemory } from "../game/memory.mjs";

const HOUR = 60000; // a game hour in clock.ms
function setup() {
  const clock = { ms: 10_000_000 }, memory = createMemory({ storage: { get: async () => null }, now: () => clock.ms });
  const mood = (id = 1, o = {}) => moodOf(id, { memory, ...o });
  return { clock, memory, mood, kinds: (id, o) => mood(id, o).map((m) => `${m.kind}:${m.cause}`) };
}

test("calm is one shared empty list", () => {
  const { memory, mood, clock } = setup();
  assert.deepEqual(mood(), []);
  assert.equal(mood(), mood(2, { spouse: 3 }));
  for (const what of ["bumped", "saw_fight", "run_over", "talked", "neighbour_drowned", "saw_run_over"]) memory.note(1, what);
  assert.equal(mood(), mood(2));
  memory.note(1, "hit");
  clock.ms += 36 * HOUR;
  assert.equal(mood(), mood(2));
});

test("struck: angry 24 hours if they fight, scared 36 if they run; sad 8", () => {
  const { memory, mood, kinds, clock } = setup();
  memory.note(1, "hit", { es: "Restrepo", en: "Restrepo" });
  const at = clock.ms;
  assert.deepEqual(kinds(), ["angry:fight", "sad:fight"]);
  assert.deepEqual(kinds(1, { flees: true }), ["scared:fight", "sad:fight"]);
  assert.deepEqual(mood()[0], { kind: "angry", since: at, left: 24 * HOUR, cause: "fight", by: "kino", where: { es: "Restrepo", en: "Restrepo" } });
  clock.ms = at + 8 * HOUR - 1;
  assert.deepEqual(kinds(), ["angry:fight", "sad:fight"]);
  clock.ms = at + 8 * HOUR;
  assert.deepEqual(kinds(), ["angry:fight"]);
  clock.ms = at + 24 * HOUR - 1;
  assert.deepEqual(kinds(), ["angry:fight"]);
  clock.ms = at + 24 * HOUR;
  assert.deepEqual(kinds(), []);
  assert.deepEqual(kinds(1, { flees: true }), ["scared:fight"]);
  clock.ms = at + 36 * HOUR;
  assert.deepEqual(kinds(1, { flees: true }), []);
  assert.equal(memory.of(1).length, 1, "the memory stays");
});

test("a new blow starts the time again", () => {
  const { memory, mood, clock } = setup();
  memory.note(1, "hit");
  clock.ms += 20 * HOUR;
  memory.note(1, "hit");
  assert.deepEqual(mood().map((m) => [m.kind, m.left]), [["angry", 24 * HOUR], ["sad", 8 * HOUR]]);
});

test("who ends up running or beaten is scared; who wins is angry", () => {
  for (const what of ["ran_away", "lost_to_kino"]) {
    const { memory, kinds, clock } = setup();
    memory.note(1, "hit");
    clock.ms += 1000;
    memory.note(1, what);
    assert.deepEqual(kinds(), ["scared:fight", "sad:fight"], what);
    clock.ms += 10 * HOUR;
    memory.note(1, "hit"); // chased and struck again
    assert.deepEqual(kinds(), ["scared:fight", "sad:fight"], what);
    clock.ms += 1000;
    memory.note(1, "beat_kino");
    assert.deepEqual(kinds(), ["angry:fight", "sad:fight"], what);
  }
});

test("the partner is sad for as long as they are, and it comes last", () => {
  const { memory, mood, kinds, clock } = setup();
  memory.note(0, "hit", "Chicó");
  assert.deepEqual(mood(5, { spouse: 0 }), [{ kind: "sad", since: clock.ms, left: 8 * HOUR, cause: "spouse", by: "kino", where: "Chicó" }]);
  clock.ms += 1000;
  memory.note(5, "hit");
  memory.note(5, "ran_away");
  assert.deepEqual(kinds(5, { spouse: 0 }), ["scared:fight", "sad:fight", "sad:spouse"]);
  clock.ms += 8 * HOUR;
  assert.deepEqual(kinds(5, { spouse: 0 }), ["scared:fight"]);
});

test("who it is about: one fear and one anger at most, each with whom", () => {
  const { memory, mood, clock } = setup();
  const told = (o) => mood(1, o).map((m) => `${m.kind}:${m.by}`);
  memory.note(1, "hit", "Restrepo", 7);
  assert.deepEqual(told(), ["angry:7", "sad:7"]);
  clock.ms += 1000;
  memory.note(1, "hit");
  memory.note(1, "ran_away");
  assert.deepEqual(told(), ["scared:kino", "angry:7", "sad:kino"]);
  clock.ms += 1000;
  memory.note(1, "hit", "Restrepo", 8); // the newest anger wins
  assert.deepEqual(told(), ["scared:kino", "angry:8", "sad:8"]);
  memory.note(1, "lost_to_kino", "Restrepo", 8);
  assert.deepEqual(told(), ["scared:8", "angry:7", "sad:8"]);
  memory.note(2, "hit", "Restrepo", 9);
  assert.deepEqual(mood(3, { spouse: 2 }).map((m) => [m.kind, m.cause, m.by]), [["sad", "spouse", 9]]);
});
