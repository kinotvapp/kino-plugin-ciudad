import test from "node:test";
import assert from "node:assert/strict";
import { moodOf, ANGRY_MS } from "../game/moods.mjs";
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
  assert.deepEqual(mood()[0], { kind: "angry", since: at, left: 24 * HOUR, cause: "fight", by: "kino", blow: true, where: { es: "Restrepo", en: "Restrepo" } });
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
  assert.deepEqual(mood(5, { spouse: 0 }), [{ kind: "sad", since: clock.ms, left: 8 * HOUR, cause: "spouse", by: "kino", blow: true, where: "Chicó" }]);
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

test("running or winning is a fight too, even with no blow taken", () => {
  for (const [what, kind] of [["ran_away", "scared"], ["beat_kino", "angry"], ["lost_to_kino", "scared"]]) {
    const { memory, mood } = setup();
    memory.note(1, what);
    assert.deepEqual(mood().map((m) => [m.kind, m.blow]), [[kind, false], ["sad", false]], what);
    assert.deepEqual(mood(2, { spouse: 1 }).map((m) => [m.cause, m.blow]), [["spouse", false]], what);
  }
});

test("a blow is one from that opponent", () => {
  const { memory, mood } = setup();
  memory.note(1, "hit", "x", 7);
  memory.note(1, "ran_away", "x", 8);
  assert.deepEqual(mood().slice(0, 2).map((m) => [m.kind, m.by, m.blow]), [["scared", 8, false], ["angry", 7, true]]);
});

test("lost after winning is fear; a defeat older than the fear no longer counts", () => {
  const a = setup();
  a.memory.note(1, "beat_kino");
  a.clock.ms += 1000;
  a.memory.note(1, "lost_to_kino");
  assert.equal(a.mood()[0].kind, "scared");
  const b = setup();
  b.memory.note(1, "lost_to_kino");
  b.clock.ms += 36 * HOUR;
  b.memory.note(1, "hit");
  assert.equal(b.mood()[0].kind, "angry");
});

test("only the partner's fights sadden, and not the one they had with each other", () => {
  const { memory, mood, kinds } = setup();
  memory.note(2, "talked"); memory.note(2, "bumped"); memory.note(2, "saw_fight");
  assert.deepEqual(mood(1, { spouse: 2 }), []);
  memory.note(1, "beat_kino", "x", 2);
  memory.note(2, "hit", "x", 1);
  memory.note(2, "lost_to_kino", "x", 1);
  assert.deepEqual(kinds(1, { spouse: 2 }), ["angry:fight", "sad:fight"]);
  memory.note(2, "hit");
  assert.deepEqual(kinds(1, { spouse: 2 }), ["angry:fight", "sad:fight", "sad:spouse"]);
});

test("losing their partner: sad for 72 hours, and no sadness for the partner's fights", () => {
  const { memory, mood, clock } = setup();
  memory.note(2, "hit");
  memory.note(1, "neighbour_drowned", "el lago", 2);
  assert.deepEqual(mood(1, { spouse: 2 }), [{ kind: "sad", since: clock.ms, left: 72 * HOUR, cause: "loss", by: 2, blow: false, where: "el lago" }]);
  assert.deepEqual(mood(1, { spouse: 3 }), [], "a neighbour is not their partner");
  clock.ms += 72 * HOUR;
  assert.deepEqual(mood(1, { spouse: 2 }), []);
});

test("robbed: angry or scared as for a blow, no sadness of a fight", () => {
  const { memory, mood, kinds } = setup();
  memory.note(1, "robbed");
  assert.deepEqual(mood().map((m) => [m.kind, m.left, m.robbed]), [["angry", 24 * HOUR, true]]);
  assert.deepEqual(kinds(1, { flees: true }), ["scared:fight"]);
  assert.deepEqual(mood(2, { spouse: 1 }), []);
});

const DAY = 1_440_000, SEVEN = 195, NINE = 325; // the days of the year 7 and 9 were born
function on(day, minute = 600) {
  const s = setup();
  s.clock.ms = day * DAY + minute * 1000;
  return { ...s, told: (id, o) => s.mood(id, { ms: s.clock.ms, ...o }).map((m) => `${m.kind}:${m.cause}:${m.by}`) };
}

test("happy the whole of their birthday, from 0:00 to 24:00", () => {
  const { mood } = on(SEVEN);
  assert.deepEqual(mood(7, { ms: SEVEN * DAY }), [{ kind: "happy", since: SEVEN * DAY, left: DAY, cause: "birthday", by: 7, blow: false, where: undefined }]);
  assert.equal(mood(7, { ms: (SEVEN + 1) * DAY - 1 })[0].left, 1);
  assert.equal(mood(7, { ms: (SEVEN + 361) * DAY - 1 })[0].kind, "happy", "every year");
  assert.equal(mood(7, { ms: SEVEN * DAY - 1 }), mood(7, { ms: (SEVEN + 1) * DAY }));
  assert.equal(mood(7, { ms: 0 }), mood(2), "the shared empty list, and without a day nobody is");
});

test("the partner is happy too, unless they lost them", () => {
  assert.deepEqual(on(NINE).told(7, { spouse: 9 }), ["happy:birthday:9"]);
  const widow = on(NINE);
  widow.memory.note(7, "neighbour_drowned", "x", 9);
  assert.deepEqual(widow.told(7, { spouse: 9 }), ["sad:loss:9"]);
});

test("fear and anger come first, happiness before the partner's sadness", () => {
  const a = on(SEVEN);
  a.memory.note(7, "hit");
  assert.deepEqual(a.told(7), ["angry:fight:kino", "sad:fight:kino", "happy:birthday:7"]);
  assert.equal(a.told(7, { flees: true })[0], "scared:fight:kino");
  const b = on(SEVEN);
  b.memory.note(9, "hit");
  assert.deepEqual(b.told(7, { spouse: 9 }), ["happy:birthday:7", "sad:spouse:kino"]);
});

test("happy since 0:00, their own before their partner's", () => {
  const { mood, told } = on(SEVEN); // 10:00; 281 was born the same day
  assert.deepEqual(mood(7, { ms: SEVEN * DAY + 600_000 }).map((m) => [m.since, m.left]), [[SEVEN * DAY, DAY - 600_000]]);
  assert.deepEqual(told(7, { spouse: 281 }), ["happy:birthday:7", "happy:birthday:281"]);
});


test("their car dented: angry or scared as for a robbery, and told apart from one", () => {
  const { memory, mood, kinds } = setup();
  memory.note(1, "car");
  assert.deepEqual(mood().map((m) => [m.kind, m.left, m.car, m.robbed]), [["angry", 24 * HOUR, true, undefined]]);
  assert.deepEqual(kinds(1, { flees: true }), ["scared:fight"]);
});

test("run over by Kino at the wheel, or their car stolen: angry or scared; not when it was another car", () => {
  for (const [what, wheel] of [["run_over", true], ["stole_car", false]]) {
    const { memory, mood, kinds } = setup();
    memory.note(1, what, null, "kino", null, wheel);
    assert.deepEqual(mood().map((m) => [m.kind, m.left, m[what]]), [["angry", 24 * HOUR, true]]);
    assert.deepEqual(kinds(1, { flees: true }), ["scared:fight"]);
  }
  const { memory, mood } = setup();
  memory.note(1, "run_over", null, "kino"); memory.note(1, "run_over", null, null);
  assert.deepEqual(mood(), []);
});

test("having heard Kino was caught, the anger at him lasts half as long", () => {
  const records = [{ what: "arrested", at: 1000, by: "kino", n: 1 }, { what: "hit", at: 0, by: "kino", n: 1 }];
  let now = ANGRY_MS / 2 - 1;
  const memory = { records: () => records, age: (e) => now - e.at };
  assert.equal(moodOf(1, { memory })[0].kind, "angry");
  now = ANGRY_MS / 2 + 1;
  assert.deepEqual(moodOf(1, { memory }).filter((m) => m.kind === "angry"), []);
  records.shift();
  assert.equal(moodOf(1, { memory })[0].kind, "angry");
});

test("a ride in his taxi, good or bad, is no blow: nobody is angry or afraid for it", () => {
  for (const what of ["good_ride", "bad_ride"]) {
    const { memory, mood } = setup();
    memory.note(1, what);
    assert.deepEqual([mood(), mood(1, { flees: true })], [[], []], what);
  }
});
